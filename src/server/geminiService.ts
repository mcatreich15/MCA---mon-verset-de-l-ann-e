import crypto from 'crypto';
import { GoogleGenAI, ThinkingLevel, Type } from '@google/genai';
import {
  normalizeBibleReferenceKey,
  parseAndValidateBibleReference,
} from '../lib/bibleValidator.ts';
import type { GeminiVerseProposal } from '../types/index.ts';

// Verified, active, free-tier-compatible Gemini models (official @google/genai catalog).
// Prohibited/deprecated models (1.5, 2.0, gemini-pro) and non-existent names are strictly excluded.
export const GEMINI_PRIMARY_MODEL = 'gemini-4-hydrogen';
export const GEMINI_FALLBACK_MODEL = 'gemini-3.1-flash-lite';
export const GEMINI_VERIFIED_CANDIDATES = [
  GEMINI_PRIMARY_MODEL,
  GEMINI_FALLBACK_MODEL,
] as const;

export type VerifiedGeminiModel = (typeof GEMINI_VERIFIED_CANDIDATES)[number];

export type GeminiErrorCode =
  | 'MISSING_API_KEY'
  | 'BAD_REQUEST'
  | 'INVALID_API_KEY'
  | 'PERMISSION_DENIED'
  | 'MODEL_NOT_FOUND'
  | 'QUOTA_EXCEEDED'
  | 'INTERNAL_ERROR'
  | 'BAD_GATEWAY'
  | 'SERVICE_UNAVAILABLE'
  | 'TIMEOUT'
  | 'NETWORK_ERROR'
  | 'INVALID_RESPONSE'
  | 'GEMINI_ERROR';

export type GeminiDiagnosticCategory =
  | 'operational'
  | 'missing_key'
  | 'invalid_key'
  | 'project_forbidden'
  | 'quota_exceeded'
  | 'model_unavailable'
  | 'api_unreachable';

export interface GeminiErrorRecord {
  diagnosticId: string;
  timestamp: string;
  errorCode: GeminiErrorCode;
  httpStatus: number;
  message: string;
  model?: string;
}

export interface GeminiModelProbeResult {
  model: string;
  listedInCatalog: boolean | null;
  available: boolean;
  latencyMs: number;
  errorCode?: GeminiErrorCode;
  httpStatus?: number;
  message?: string;
}

export interface GeminiDiagnosticReport {
  diagnosticId: string;
  testedAt: string;
  apiKeyPresent: boolean;
  connectivityOk: boolean;
  category: GeminiDiagnosticCategory;
  summary: string;
  primaryModel: GeminiModelProbeResult;
  fallbackModel: GeminiModelProbeResult;
  canGenerateTestResponse: boolean;
  discoveredVerifiedModels: string[];
  lastError: GeminiErrorRecord | null;
}

export interface GeminiStatusSnapshot {
  configured: boolean;
  primaryModel: string;
  fallbackModel: string;
  lastDiagnostic: GeminiDiagnosticReport | null;
  lastError: GeminiErrorRecord | null;
}

export interface GeminiModelAttempt {
  model: string;
  attempt: number;
  outcome: 'ok' | 'error';
  errorCode?: GeminiErrorCode;
  httpStatus?: number;
  durationMs: number;
}

export interface GeminiClientLike {
  models: {
    generateContent: GoogleGenAI['models']['generateContent'];
    list?: GoogleGenAI['models']['list'];
  };
}

export interface GeminiRuntimeOptions {
  aiClientOverride?: GeminiClientLike;
  sleepOverride?: (ms: number) => Promise<void>;
  nowOverride?: () => number;
  skipModelDiscovery?: boolean;
}

const PER_CALL_TIMEOUT_MS: Record<string, number> = {
  [GEMINI_PRIMARY_MODEL]: 35_000,
  [GEMINI_FALLBACK_MODEL]: 30_000,
};
const DIAGNOSTIC_CALL_TIMEOUT_MS = 18_000;
const MODEL_LIST_CACHE_TTL_MS = 5 * 60 * 1000;
const MAX_RETRIES_PER_MODEL_TRANSIENT = 2; // Max 2 retries = max 3 attempts per model
const MAX_RETRIES_PER_MODEL_QUOTA = 1; // Strictly bounded: max 1 retry if short retryDelay

let modelCatalogCache: {
  fetchedAt: number;
  verifiedAvailable: VerifiedGeminiModel[];
} | null = null;

let lastDiagnosticReport: GeminiDiagnosticReport | null = null;
let lastErrorRecord: GeminiErrorRecord | null = null;

export function generateDiagnosticId(): string {
  const datePart = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  const randPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `GEM-${datePart}-${randPart}`;
}

export function resetGeminiRuntimeStateForTests(): void {
  modelCatalogCache = null;
  lastDiagnosticReport = null;
  lastErrorRecord = null;
}

export function isGeminiConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  return Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY' && apiKey.length >= 10);
}

export function getGeminiStatusSnapshot(): GeminiStatusSnapshot {
  return {
    configured: isGeminiConfigured(),
    primaryModel: GEMINI_PRIMARY_MODEL,
    fallbackModel: GEMINI_FALLBACK_MODEL,
    lastDiagnostic: lastDiagnosticReport,
    lastError: lastErrorRecord,
  };
}

function recordLastError(err: GeminiServiceError, model?: string): GeminiErrorRecord {
  const rec: GeminiErrorRecord = {
    diagnosticId: err.diagnosticId,
    timestamp: new Date().toISOString(),
    errorCode: err.errorCode,
    httpStatus: err.status,
    message: err.message,
    model,
  };
  lastErrorRecord = rec;
  return rec;
}

export class GeminiServiceError extends Error {
  status: number;
  errorCode: GeminiErrorCode;
  diagnosticId: string;
  retryable: boolean;
  failoverAllowed: boolean;
  retryAfterMs?: number;

  constructor(options: {
    message: string;
    status: number;
    errorCode: GeminiErrorCode;
    diagnosticId?: string;
    retryable?: boolean;
    failoverAllowed?: boolean;
    retryAfterMs?: number;
  }) {
    super(options.message);
    this.name = 'GeminiServiceError';
    this.status = options.status;
    this.errorCode = options.errorCode;
    this.diagnosticId = options.diagnosticId || generateDiagnosticId();
    this.retryable = Boolean(options.retryable);
    this.failoverAllowed = Boolean(options.failoverAllowed);
    this.retryAfterMs = options.retryAfterMs;
  }
}

export function createGeminiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY?.trim();
  if (!apiKey || apiKey === 'MY_GEMINI_API_KEY' || apiKey.length < 10) {
    throw new GeminiServiceError({
      message:
        "Clé API Gemini absente côté serveur. Ajoutez le secret GEMINI_API_KEY dans les paramètres Google AI Studio, puis redémarrez l'application.",
      status: 503,
      errorCode: 'MISSING_API_KEY',
      retryable: false,
      failoverAllowed: false,
    });
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: {
      headers: {
        'User-Agent': 'aistudio-build',
      },
    },
  });
}

function extractHttpStatus(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const obj = err as Record<string, unknown>;
  if (typeof obj.status === 'number' && obj.status >= 100 && obj.status <= 599) {
    return obj.status;
  }
  if (typeof obj.statusCode === 'number' && obj.statusCode >= 100 && obj.statusCode <= 599) {
    return obj.statusCode;
  }
  if (typeof obj.code === 'number' && obj.code >= 100 && obj.code <= 599) {
    return obj.code;
  }
  const nested = obj.error as Record<string, unknown> | undefined;
  if (nested && typeof nested.code === 'number' && nested.code >= 100 && nested.code <= 599) {
    return nested.code;
  }
  const msg = err instanceof Error ? err.message : String(err);
  const jsonCodeMatch = msg.match(/"code"\s*:\s*(\d{3})/);
  if (jsonCodeMatch) {
    const parsed = Number(jsonCodeMatch[1]);
    if (parsed >= 400 && parsed <= 599) return parsed;
  }
  const httpMatch = msg.match(/\b(?:HTTP|status)\s*[:=]?\s*(400|401|403|404|408|429|500|502|503|504)\b/i);
  if (httpMatch) {
    return Number(httpMatch[1]);
  }
  return undefined;
}

export function extractRetryAfterMs(err: unknown): number | undefined {
  if (!err || typeof err !== 'object') return undefined;
  const obj = err as Record<string, unknown>;
  const headers = obj.headers as Record<string, unknown> | { get?: (k: string) => string | null } | undefined;
  let retryHeader: string | null | undefined;
  if (headers) {
    if (typeof (headers as { get?: unknown }).get === 'function') {
      retryHeader = (headers as { get: (k: string) => string | null }).get('retry-after');
    } else {
      const rec = headers as Record<string, unknown>;
      const raw = rec['retry-after'] ?? rec['Retry-After'];
      if (typeof raw === 'string') retryHeader = raw;
    }
  }
  if (retryHeader) {
    const sec = Number(retryHeader.trim());
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(Math.round(sec * 1000), 15_000);
    }
  }

  // Parse Google API JSON retryDelay (e.g., "retryDelay": "4s" or "2.5s")
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  const retryDelayMatch = rawMsg.match(/"retryDelay"\s*:\s*"(\d+(?:\.\d+)?)s"/i);
  if (retryDelayMatch) {
    const sec = Number(retryDelayMatch[1]);
    if (Number.isFinite(sec) && sec > 0) {
      return Math.min(Math.round(sec * 1000), 15_000);
    }
  }
  return undefined;
}

export function classifyGeminiError(err: unknown, diagnosticId?: string): GeminiServiceError {
  if (err instanceof GeminiServiceError) {
    return err;
  }

  const diagId = diagnosticId || generateDiagnosticId();
  const rawMsg = err instanceof Error ? err.message : String(err ?? '');
  const lower = rawMsg.toLowerCase();
  const httpStatus = extractHttpStatus(err);
  const retryAfterMs = extractRetryAfterMs(err);

  // 1. Timeout / Abort (408 / 504)
  if (
    httpStatus === 408 ||
    httpStatus === 504 ||
    (err instanceof Error && err.name === 'AbortError') ||
    lower.includes('deadline_exceeded') ||
    lower.includes('timeout') ||
    lower.includes('timed out') ||
    lower.includes('délai')
  ) {
    return new GeminiServiceError({
      message:
        "Le délai d'attente de réponse de Gemini a été dépassé (HTTP 504). Essayez un lot de 10 ou 20 versets, ou relancez dans quelques instants.",
      status: 504,
      errorCode: 'TIMEOUT',
      diagnosticId: diagId,
      retryable: true,
      failoverAllowed: true,
      retryAfterMs,
    });
  }

  // 2. HTTP 401 — Missing or invalid API key (NEVER retry, NEVER failover)
  if (
    httpStatus === 401 ||
    lower.includes('api_key_invalid') ||
    lower.includes('api key not valid') ||
    lower.includes('invalid api key') ||
    lower.includes('unauthenticated')
  ) {
    return new GeminiServiceError({
      message:
        "Clé API Gemini invalide côté serveur (HTTP 401). Vérifiez le secret GEMINI_API_KEY dans les paramètres Google AI Studio.",
      status: 401,
      errorCode: 'INVALID_API_KEY',
      diagnosticId: diagId,
      retryable: false,
      failoverAllowed: false,
    });
  }

  // 3. HTTP 403 — Permission denied / restricted project / disabled API (NEVER retry, NEVER failover)
  if (
    httpStatus === 403 ||
    lower.includes('permission_denied') ||
    lower.includes('permission denied') ||
    lower.includes('forbidden') ||
    lower.includes('api has not been used') ||
    lower.includes('caller does not have permission')
  ) {
    return new GeminiServiceError({
      message:
        "Accès refusé par Google Gemini (HTTP 403). Le projet ou la clé API configurée n'est pas autorisé à utiliser cette ressource ou l'API Generative Language est désactivée.",
      status: 403,
      errorCode: 'PERMISSION_DENIED',
      diagnosticId: diagId,
      retryable: false,
      failoverAllowed: false,
    });
  }

  // 4. HTTP 404 — Model or resource not found (NO retry on same model, YES failover to fallback model)
  if (
    httpStatus === 404 ||
    lower.includes('not_found') ||
    lower.includes('is not found') ||
    lower.includes('model not found') ||
    lower.includes('is not supported for generatecontent')
  ) {
    return new GeminiServiceError({
      message:
        "Le modèle Gemini demandé n'est pas disponible pour ce projet (HTTP 404). Lancez le diagnostic Gemini pour vérifier les modèles actifs.",
      status: 404,
      errorCode: 'MODEL_NOT_FOUND',
      diagnosticId: diagId,
      retryable: false,
      failoverAllowed: true,
    });
  }

  // 5. HTTP 400 — Bad request / invalid parameters (NEVER retry, NEVER failover)
  if (
    httpStatus === 400 ||
    lower.includes('invalid_argument') ||
    lower.includes('bad request')
  ) {
    return new GeminiServiceError({
      message:
        "Requête refusée par l'API Gemini (HTTP 400 — paramètres de génération invalides). Vérifiez le thème, le verset de base ou la traduction sélectionnée.",
      status: 400,
      errorCode: 'BAD_REQUEST',
      diagnosticId: diagId,
      retryable: false,
      failoverAllowed: false,
    });
  }

  // 6. HTTP 429 — Quota / Rate Limit (Strictly bounded, NEVER infinite loop)
  if (
    httpStatus === 429 ||
    lower.includes('resource_exhausted') ||
    lower.includes('quota') ||
    lower.includes('rate limit') ||
    lower.includes('too many requests')
  ) {
    return new GeminiServiceError({
      message:
        "Le quota de l'API Gemini est atteint pour ce projet (HTTP 429). Patientez quelques instants ou vérifiez les limites de votre compte Google AI Studio.",
      status: 429,
      errorCode: 'QUOTA_EXCEEDED',
      diagnosticId: diagId,
      retryable: true,
      failoverAllowed: true,
      retryAfterMs,
    });
  }

  // 7. HTTP 503 — Temporarily unavailable / high demand (Transient: bounded retry + failover)
  if (
    httpStatus === 503 ||
    lower.includes('unavailable') ||
    lower.includes('high demand') ||
    lower.includes('overloaded')
  ) {
    return new GeminiServiceError({
      message:
        "Le service Gemini est temporairement surchargé (HTTP 503). Veuillez réessayer dans quelques instants.",
      status: 503,
      errorCode: 'SERVICE_UNAVAILABLE',
      diagnosticId: diagId,
      retryable: true,
      failoverAllowed: true,
      retryAfterMs,
    });
  }

  // 8. HTTP 502 / 500 — Upstream internal server error (Transient: bounded retry + failover)
  if (httpStatus === 502) {
    return new GeminiServiceError({
      message:
        "Passerelle Google Gemini momentanément indisponible (HTTP 502). Veuillez réessayer dans quelques instants.",
      status: 502,
      errorCode: 'BAD_GATEWAY',
      diagnosticId: diagId,
      retryable: true,
      failoverAllowed: true,
      retryAfterMs,
    });
  }

  if (httpStatus === 500 || lower.includes('internal error') || lower.includes('internal_error')) {
    return new GeminiServiceError({
      message:
        "Erreur interne temporaire côté serveur Google Gemini (HTTP 500). Veuillez réessayer dans quelques instants.",
      status: 500,
      errorCode: 'INTERNAL_ERROR',
      diagnosticId: diagId,
      retryable: true,
      failoverAllowed: true,
      retryAfterMs,
    });
  }

  // 9. Network / connectivity failure
  if (
    lower.includes('fetch failed') ||
    lower.includes('enotfound') ||
    lower.includes('econnrefused') ||
    lower.includes('econnreset') ||
    lower.includes('etimedout') ||
    lower.includes('network')
  ) {
    return new GeminiServiceError({
      message:
        "Impossible de joindre l'API Google Gemini depuis le serveur MCA (erreur réseau). Vérifiez la connectivité et réessayez.",
      status: 502,
      errorCode: 'NETWORK_ERROR',
      diagnosticId: diagId,
      retryable: true,
      failoverAllowed: true,
    });
  }

  // 10. Malformed JSON / unparseable model output
  if (lower.includes('json') || lower.includes('unexpected token') || lower.includes('inattendue')) {
    return new GeminiServiceError({
      message:
        "La réponse renvoyée par Gemini n'était pas un tableau JSON exploitable. Veuillez relancer la génération.",
      status: 502,
      errorCode: 'INVALID_RESPONSE',
      diagnosticId: diagId,
      retryable: true,
      failoverAllowed: true,
    });
  }

  return new GeminiServiceError({
    message: `Erreur technique lors de l'appel à Gemini (${httpStatus ? `HTTP ${httpStatus}` : 'incident imprévu'}). Consultez les journaux serveur avec l'identifiant de diagnostic.`,
    status: httpStatus && httpStatus >= 400 && httpStatus <= 599 ? httpStatus : 502,
    errorCode: 'GEMINI_ERROR',
    diagnosticId: diagId,
    retryable: false,
    failoverAllowed: true,
  });
}

async function callWithTimeout<T>(
  fn: () => Promise<T>,
  timeoutMs: number,
  diagnosticId: string
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return new Promise<T>((resolve, reject) => {
    timer = setTimeout(() => {
      reject(
        new GeminiServiceError({
          message:
            "Le délai d'attente de réponse de Gemini a été dépassé (HTTP 504). Essayez un lot plus petit ou relancez.",
          status: 504,
          errorCode: 'TIMEOUT',
          diagnosticId,
          retryable: true,
          failoverAllowed: true,
        })
      );
    }, timeoutMs);

    fn()
      .then((res) => {
        if (timer) clearTimeout(timer);
        resolve(res);
      })
      .catch((err) => {
        if (timer) clearTimeout(timer);
        reject(err);
      });
  });
}

function defaultSleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function normalizeModelId(rawName: string): string {
  return rawName.trim().replace(/^models\//i, '');
}

/**
 * Dynamically inspects available Gemini models via `ai.models.list()` (cached 5 min)
 * and filters strictly to our verified allowlist (`gemini-4-hydrogen`, `gemini-3.1-flash-lite`)
 * supporting `generateContent`.
 */
export async function discoverVerifiedModels(
  ai: GeminiClientLike,
  options?: { forceRefresh?: boolean; diagnosticId?: string; nowFn?: () => number }
): Promise<{
  verifiedModels: VerifiedGeminiModel[];
  catalogChecked: boolean;
  fatalError?: GeminiServiceError;
}> {
  const now = (options?.nowFn ?? Date.now)();
  if (
    !options?.forceRefresh &&
    modelCatalogCache &&
    now - modelCatalogCache.fetchedAt < MODEL_LIST_CACHE_TTL_MS &&
    modelCatalogCache.verifiedAvailable.length > 0
  ) {
    return {
      verifiedModels: [...modelCatalogCache.verifiedAvailable],
      catalogChecked: true,
    };
  }

  if (!ai.models.list) {
    return {
      verifiedModels: [...GEMINI_VERIFIED_CANDIDATES],
      catalogChecked: false,
    };
  }

  try {
    const diagId = options?.diagnosticId || generateDiagnosticId();
    const discoveredSet = new Set<string>();
    const pager = await callWithTimeout(
      () => ai.models.list!({ config: { pageSize: 100 } }),
      10_000,
      diagId
    );

    let count = 0;
    for await (const model of pager) {
      count++;
      if (count > 250) break;
      const cleanName = model?.name ? normalizeModelId(model.name) : '';
      const actions = Array.isArray(model?.supportedActions) ? model.supportedActions : [];
      const supportsGenerate =
        actions.length === 0 ||
        actions.some((a) => String(a).toLowerCase() === 'generatecontent');
      if (cleanName && supportsGenerate) {
        discoveredSet.add(cleanName);
      }
    }

    const verifiedAvailable = GEMINI_VERIFIED_CANDIDATES.filter((candidate) =>
      discoveredSet.has(candidate)
    );

    if (verifiedAvailable.length > 0) {
      modelCatalogCache = {
        fetchedAt: now,
        verifiedAvailable: [...verifiedAvailable],
      };
      return {
        verifiedModels: [...verifiedAvailable],
        catalogChecked: true,
      };
    }

    // Catalog returned successfully, none of the expected names matched (keep static allowlist as probe fallback)
    return {
      verifiedModels: [...GEMINI_VERIFIED_CANDIDATES],
      catalogChecked: true,
    };
  } catch (err) {
    const classified = classifyGeminiError(err, options?.diagnosticId);
    // Propagate immediate auth/permission failures (401/403) without wasting extra calls
    if (
      classified.errorCode === 'INVALID_API_KEY' ||
      classified.errorCode === 'PERMISSION_DENIED' ||
      classified.errorCode === 'MISSING_API_KEY'
    ) {
      return {
        verifiedModels: [],
        catalogChecked: false,
        fatalError: classified,
      };
    }
    // On transient list error, proceed with verified candidate allowlist
    return {
      verifiedModels: [...GEMINI_VERIFIED_CANDIDATES],
      catalogChecked: false,
    };
  }
}

// ---------- PUBLIC-DOMAIN LOUIS SEGOND 1910 VERIFICATION CACHE ----------
const lsgChapterCache = new Map<string, Map<number, string> | null>();

function cleanBibleVerseText(raw: string): string {
  return raw
    .replace(/<[^>]+>/g, '')
    .replace(/\s+/g, ' ')
    .replace(/^«\s*|\s*»$/g, '')
    .trim();
}

async function fetchLsgChapter(
  bookNumber: number,
  chapter: number
): Promise<Map<number, string> | null> {
  const cacheKey = `${bookNumber}:${chapter}`;
  if (lsgChapterCache.has(cacheKey)) {
    return lsgChapterCache.get(cacheKey) ?? null;
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6_000);
    const resp = await fetch(
      `https://api.getbible.net/v2/ls1910/${bookNumber}/${chapter}.json`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (resp.ok) {
      const data = (await resp.json()) as {
        verses?: Array<{ verse?: number; text?: string }>;
      };
      if (Array.isArray(data.verses) && data.verses.length > 0) {
        const map = new Map<number, string>();
        for (const v of data.verses) {
          if (typeof v.verse === 'number' && typeof v.text === 'string') {
            map.set(v.verse, cleanBibleVerseText(v.text));
          }
        }
        lsgChapterCache.set(cacheKey, map);
        return map;
      }
    }
  } catch {
    // Fallback below
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 6_000);
    const resp = await fetch(
      `https://bolls.life/get-chapter/FRLSG/${bookNumber}/${chapter}/`,
      { signal: ctrl.signal }
    );
    clearTimeout(timer);
    if (resp.ok) {
      const data = (await resp.json()) as Array<{ verse?: number; text?: string }>;
      if (Array.isArray(data) && data.length > 0) {
        const map = new Map<number, string>();
        for (const v of data) {
          if (typeof v.verse === 'number' && typeof v.text === 'string') {
            map.set(v.verse, cleanBibleVerseText(v.text));
          }
        }
        lsgChapterCache.set(cacheKey, map);
        return map;
      }
    }
  } catch {
    // Degrade gracefully without failing generation
  }

  lsgChapterCache.set(cacheKey, null);
  return null;
}

function isLouisSegond1910(translation: string): boolean {
  const norm = translation.toLowerCase();
  return norm.includes('1910') || norm.includes('(lsg)') || norm === 'lsg';
}

interface RawGeminiVerseItem {
  book?: string;
  chapter?: string;
  verse?: string;
  reference?: string;
  text?: string;
  translation?: string;
  themeRelation?: string;
}

const VERSE_RESPONSE_SCHEMA = {
  type: Type.ARRAY,
  items: {
    type: Type.OBJECT,
    properties: {
      book: {
        type: Type.STRING,
        description: 'Nom canonique du livre biblique en français (ex: Éphésiens, Psaume, Deutéronome).',
      },
      chapter: {
        type: Type.STRING,
        description: 'Numéro du chapitre uniquement (ex: 28).',
      },
      verse: {
        type: Type.STRING,
        description: 'Numéro du verset ou plage courte (ex: 8 ou 5-6).',
      },
      reference: {
        type: Type.STRING,
        description: 'Référence biblique complète en français (ex: Deutéronome 28:8).',
      },
      text: {
        type: Type.STRING,
        description: 'Texte exact du verset biblique en français selon la traduction demandée.',
      },
      translation: {
        type: Type.STRING,
        description: 'Nom de la traduction biblique utilisée.',
      },
      themeRelation: {
        type: Type.STRING,
        description: 'Courte explication (1 à 2 phrases) du lien spirituel avec le thème annuel.',
      },
    },
    required: ['book', 'chapter', 'verse', 'reference', 'text', 'translation', 'themeRelation'],
  },
};

function computeBackoffMs(attemptIndex: number, retryAfterMs?: number): number {
  const jitter = Math.floor(Math.random() * 400);
  const exponential = 1000 * Math.pow(2, attemptIndex) + jitter; // ~1s, ~2s
  if (typeof retryAfterMs === 'number' && retryAfterMs > 0) {
    return Math.min(Math.max(retryAfterMs, 600), 8_000);
  }
  return Math.min(exponential, 6_000);
}

async function generateVersesBatch(
  ai: GeminiClientLike,
  modelsToTry: readonly string[],
  params: {
    year: string;
    theme: string;
    baseVerseReference: string;
    baseVerseText: string;
    spiritualOrientation: string;
    translation: string;
    batchSize: number;
    excludeReferences: string[];
    includeBaseVerse: boolean;
    allowSameChapter: boolean;
  },
  context: {
    diagnosticId: string;
    deadlineMs: number;
    attempts: GeminiModelAttempt[];
    sleepFn: (ms: number) => Promise<void>;
    nowFn: () => number;
  }
): Promise<{ items: RawGeminiVerseItem[]; modelUsed: string; fallbackUsed: boolean }> {
  const prompt = [
    `Tu es un assistant de recherche biblique rigoureux pour la Mission de Christ en Action (MCA).`,
    `Ta mission est de proposer exactement ${params.batchSize} passages bibliques authentiques et distincts, en français, dans la traduction « ${params.translation} », en lien spirituel direct avec le thème annuel suivant :`,
    params.year ? `- Année de l'édition : ${params.year}` : '',
    `- Thème officiel : ${params.theme}`,
    `- Verset de base de l'année${params.includeBaseVerse ? ' (peut être inclus si pertinent)' : ' (À EXCLURE IMPÉRATIVEMENT des propositions)'} : ${params.baseVerseReference}${params.baseVerseText ? ` — « ${params.baseVerseText} »` : ''}`,
    params.spiritualOrientation ? `- Orientation spirituelle : ${params.spiritualOrientation}` : '',
    params.excludeReferences.length > 0
      ? `- Références déjà existantes à EXCLURE absolument : ${params.excludeReferences.slice(0, 140).join(', ')}`
      : '',
    ``,
    `RÈGLES BIBLIQUES STRICTES :`,
    `1. Ne JAMAIS inventer de verset, de chapitre ou de numéro de verset. Chaque passage doit exister réellement dans le canon biblique (66 livres) en français.`,
    `2. Pour chaque passage, renseigne précisément : le nom canonique du livre en français (ex: « Deutéronome », « Psaume », « Éphésiens »), le numéro de chapitre (ex: « 28 »), le numéro de verset ou petite plage (ex: « 8 » ou « 5-6 »), et la référence complète (ex: « Deutéronome 28:8 »).`,
    `3. Le texte doit correspondre fidèlement à la traduction « ${params.translation} » en français soigné, sans numéro de verset collé au début du texte et sans guillemets englobants.`,
    params.includeBaseVerse
      ? `4. Le verset de base (${params.baseVerseReference}) est autorisé sur demande de l'administrateur.`
      : `4. Ne JAMAIS proposer le verset de base (${params.baseVerseReference}).`,
    params.allowSameChapter
      ? `5. Plusieurs versets pertinents peuvent provenir d'un même chapitre s'ils restent distincts et édifiants.`
      : `5. Privilégie des chapitres variés (évite de proposer plusieurs versets du même chapitre).`,
    `6. Fournis pour chaque verset une explication courte (1 à 2 phrases) du lien concret avec le thème annuel.`,
    `7. Aucun doublon de référence dans ta réponse.`,
  ]
    .filter(Boolean)
    .join('\n');

  let lastClassified: GeminiServiceError | null = null;

  for (let modelIndex = 0; modelIndex < modelsToTry.length; modelIndex++) {
    const modelName = modelsToTry[modelIndex];
    const isGemini4 = modelName.startsWith('gemini-4-');
    const baseTimeout = PER_CALL_TIMEOUT_MS[modelName] ?? 30_000;

    // Max retries per model is strictly bounded (max 2 retries on transient errors = 3 attempts total).
    for (let attempt = 0; attempt <= MAX_RETRIES_PER_MODEL_TRANSIENT; attempt++) {
      const remainingBudget = context.deadlineMs - context.nowFn();
      if (remainingBudget <= 2_500) {
        const timeoutErr =
          lastClassified ||
          new GeminiServiceError({
            message:
              "Le délai global de génération Gemini a été atteint. Essayez un lot de 10 ou 20 versets.",
            status: 504,
            errorCode: 'TIMEOUT',
            diagnosticId: context.diagnosticId,
            retryable: false,
            failoverAllowed: false,
          });
        throw timeoutErr;
      }

      const callTimeoutMs = Math.min(baseTimeout, Math.max(remainingBudget - 500, 3_000));
      const attemptStart = context.nowFn();

      try {
        const response = await callWithTimeout(
          () =>
            ai.models.generateContent({
              model: modelName,
              contents: prompt,
              config: {
                // Gemini 4 models support ThinkingLevel.LOW and should NOT receive temperature/topP/topK
                ...(isGemini4
                  ? {
                      thinkingConfig: {
                        thinkingLevel: ThinkingLevel.LOW,
                      },
                    }
                  : {}),
                systemInstruction:
                  'Tu es un assistant de recherche biblique francophone rigoureux. Tu réponds uniquement par un tableau JSON strict conforme au schéma demandé. Tu ne dois jamais inventer de verset ni de référence biblique.',
                responseMimeType: 'application/json',
                responseSchema: VERSE_RESPONSE_SCHEMA,
              },
            }),
          callTimeoutMs,
          context.diagnosticId
        );

        const rawText = (response.text ?? '').trim();
        if (!rawText) {
          throw new GeminiServiceError({
            message: 'Gemini a retourné une réponse vide. Veuillez relancer la génération.',
            status: 502,
            errorCode: 'INVALID_RESPONSE',
            diagnosticId: context.diagnosticId,
            retryable: true,
            failoverAllowed: true,
          });
        }

        const cleanedJson = rawText
          .replace(/^```(?:json)?\s*/i, '')
          .replace(/\s*```$/i, '')
          .trim();

        const parsed = JSON.parse(cleanedJson) as RawGeminiVerseItem[];
        if (!Array.isArray(parsed)) {
          throw new GeminiServiceError({
            message: 'Réponse JSON inattendue de Gemini (tableau de versets attendu).',
            status: 502,
            errorCode: 'INVALID_RESPONSE',
            diagnosticId: context.diagnosticId,
            retryable: true,
            failoverAllowed: true,
          });
        }

        context.attempts.push({
          model: modelName,
          attempt: attempt + 1,
          outcome: 'ok',
          durationMs: context.nowFn() - attemptStart,
        });

        return {
          items: parsed,
          modelUsed: modelName,
          fallbackUsed: modelIndex > 0,
        };
      } catch (err) {
        const classified = classifyGeminiError(err, context.diagnosticId);
        lastClassified = classified;
        recordLastError(classified, modelName);

        context.attempts.push({
          model: modelName,
          attempt: attempt + 1,
          outcome: 'error',
          errorCode: classified.errorCode,
          httpStatus: classified.status,
          durationMs: context.nowFn() - attemptStart,
        });

        console.warn('[Gemini Attempt Failed]', {
          diagnosticId: context.diagnosticId,
          model: modelName,
          attempt: attempt + 1,
          errorCode: classified.errorCode,
          httpStatus: classified.status,
        });

        // Non-retryable & non-failover errors (400, 401, 403, MISSING_API_KEY): STOP IMMEDIATELY!
        if (!classified.retryable && !classified.failoverAllowed) {
          throw classified;
        }

        // 404 MODEL_NOT_FOUND: Do NOT retry on the same missing model; fail over immediately to fallback model!
        if (classified.errorCode === 'MODEL_NOT_FOUND') {
          break;
        }

        // 429 QUOTA_EXCEEDED: Strictly bounded — never loop!
        // If a short retryDelay is given (<= 5s) and we haven't retried yet on this model, do at most 1 retry;
        // otherwise move on to fallback model (or stop if none left).
        if (classified.errorCode === 'QUOTA_EXCEEDED') {
          const canSingleRetry =
            attempt < MAX_RETRIES_PER_MODEL_QUOTA &&
            typeof classified.retryAfterMs === 'number' &&
            classified.retryAfterMs <= 5_000 &&
            context.deadlineMs - context.nowFn() > classified.retryAfterMs + 5_000;
          if (canSingleRetry) {
            await context.sleepFn(classified.retryAfterMs!);
            continue;
          }
          break;
        }

        // INVALID_RESPONSE: max 1 retry per model
        if (classified.errorCode === 'INVALID_RESPONSE') {
          if (attempt < 1 && context.deadlineMs - context.nowFn() > 5_000) {
            await context.sleepFn(computeBackoffMs(attempt));
            continue;
          }
          break;
        }

        // Transient errors (500, 502, 503, 504, 408, NETWORK_ERROR):
        // Bounded retry (max 2 retries per model = 3 total attempts) with exponential backoff + jitter
        if (classified.retryable && attempt < MAX_RETRIES_PER_MODEL_TRANSIENT) {
          const waitMs = computeBackoffMs(attempt, classified.retryAfterMs);
          if (context.deadlineMs - context.nowFn() > waitMs + 4_000) {
            await context.sleepFn(waitMs);
            continue;
          }
        }

        // Exhausted retries on this model -> break to try fallback model (if any)
        break;
      }
    }
  }

  throw (
    lastClassified ||
    new GeminiServiceError({
      message:
        "Impossible d'obtenir une réponse de Gemini après bascule sur les modèles disponibles.",
      status: 503,
      errorCode: 'SERVICE_UNAVAILABLE',
      diagnosticId: context.diagnosticId,
    })
  );
}

export interface GenerateAndVerifyParams {
  year: string;
  theme: string;
  baseVerseReference: string;
  baseVerseText: string;
  spiritualOrientation: string;
  translation: string;
  requestedCount: number;
  existingReferences: string[];
  includeBaseVerse: boolean;
  allowSameChapter: boolean;
}

export interface GenerateAndVerifyResult {
  proposals: GeminiVerseProposal[];
  requestedCount: number;
  generatedCount: number;
  verifiedCount: number;
  rejectedInvalidCount: number;
  model: string;
  fallbackUsed: boolean;
  diagnosticId: string;
  partialFailure: boolean;
  warningMessage?: string;
  attemptsSummary: GeminiModelAttempt[];
  disclaimer: string;
}

export async function generateAndVerifyVerses(
  params: GenerateAndVerifyParams,
  runtime?: GeminiRuntimeOptions
): Promise<GenerateAndVerifyResult> {
  const diagnosticId = generateDiagnosticId();
  const nowFn = runtime?.nowOverride ?? Date.now;
  const sleepFn = runtime?.sleepOverride ?? defaultSleep;
  const startMs = nowFn();

  const totalBudgetMs = params.requestedCount >= 50 ? 130_000 : 75_000;
  const deadlineMs = startMs + totalBudgetMs;

  const ai: GeminiClientLike = runtime?.aiClientOverride ?? createGeminiClient();

  let modelsToTry: readonly string[] = GEMINI_VERIFIED_CANDIDATES;
  if (!runtime?.skipModelDiscovery) {
    const discovery = await discoverVerifiedModels(ai, { diagnosticId, nowFn });
    if (discovery.fatalError) {
      recordLastError(discovery.fatalError);
      throw discovery.fatalError;
    }
    if (discovery.verifiedModels.length > 0) {
      modelsToTry = discovery.verifiedModels;
    }
  }

  const excludeKeys = new Set<string>();
  const excludeDisplay: string[] = [];

  if (!params.includeBaseVerse && params.baseVerseReference.trim()) {
    const baseKey = normalizeBibleReferenceKey(params.baseVerseReference);
    if (baseKey) excludeKeys.add(baseKey);
    excludeDisplay.push(params.baseVerseReference.trim());
  }

  for (const ref of params.existingReferences) {
    if (typeof ref !== 'string' || !ref.trim()) continue;
    const key = normalizeBibleReferenceKey(ref);
    if (key) excludeKeys.add(key);
    excludeDisplay.push(ref.trim());
  }

  const chapterUsedSet = new Set<string>();
  const proposals: GeminiVerseProposal[] = [];
  const attempts: GeminiModelAttempt[] = [];
  let verifiedCount = 0;
  let rejectedInvalidCount = 0;

  const batchSizes: number[] =
    params.requestedCount === 100
      ? [25, 25, 25, 25]
      : params.requestedCount === 50
        ? [25, 25]
        : [params.requestedCount];

  const isLsg = isLouisSegond1910(params.translation);

  const processRawBatch = async (rawItems: RawGeminiVerseItem[]) => {
    const parsedEntries = rawItems.map((item) => {
      if (!item || (!item.reference && !item.book) || !item.text) {
        return { item, parsed: null };
      }
      return {
        item,
        parsed: parseAndValidateBibleReference({
          reference: item.reference,
          book: item.book,
          chapter: item.chapter,
          verse: item.verse,
        }),
      };
    });

    const uniqueChapters = new Map<string, { bookNumber: number; chapter: number }>();
    for (const entry of parsedEntries) {
      if (entry.parsed?.valid && entry.parsed.book && entry.parsed.chapter) {
        const ck = `${entry.parsed.book.number}:${entry.parsed.chapter}`;
        if (!uniqueChapters.has(ck)) {
          uniqueChapters.set(ck, {
            bookNumber: entry.parsed.book.number,
            chapter: entry.parsed.chapter,
          });
        }
      }
    }
    await Promise.all(
      Array.from(uniqueChapters.values()).map(({ bookNumber, chapter }) =>
        fetchLsgChapter(bookNumber, chapter)
      )
    );

    for (const { item, parsed } of parsedEntries) {
      if (proposals.length >= params.requestedCount) break;
      if (
        !parsed ||
        !parsed.valid ||
        !parsed.book ||
        !parsed.chapter ||
        !parsed.verseStart ||
        !item.text
      ) {
        rejectedInvalidCount++;
        continue;
      }

      if (excludeKeys.has(parsed.normalizedKey)) {
        continue;
      }

      const chapterKey = `${parsed.book.number}:${parsed.chapter}`;
      if (!params.allowSameChapter && chapterUsedSet.has(chapterKey)) {
        continue;
      }

      const lsgChapter = await fetchLsgChapter(parsed.book.number, parsed.chapter);
      let finalText = cleanBibleVerseText(item.text).slice(0, 1800);
      let verificationStatus: GeminiVerseProposal['verificationStatus'] =
        'reference_valid_text_to_verify';
      let verificationNote =
        'Référence canonique vérifiée — Texte proposé par Gemini à contrôler manuellement avant approbation.';
      let verifiedSourceName: string | undefined;

      if (lsgChapter) {
        const endVerse = parsed.verseEnd ?? parsed.verseStart;
        const verifiedFragments: string[] = [];
        let allVersesExist = true;
        for (let v = parsed.verseStart; v <= endVerse; v++) {
          const officialText = lsgChapter.get(v);
          if (!officialText) {
            allVersesExist = false;
            break;
          }
          verifiedFragments.push(officialText);
        }

        if (!allVersesExist) {
          rejectedInvalidCount++;
          continue;
        }

        if (isLsg) {
          finalText = verifiedFragments.join(' ').slice(0, 1800);
          verificationStatus = 'verified_source';
          verifiedSourceName = 'Louis Segond 1910 (Domaine public)';
          verificationNote =
            'Référence et texte vérifiés sur la Bible Louis Segond 1910 (domaine public).';
          verifiedCount++;
        } else {
          verificationStatus = 'reference_valid_text_to_verify';
          verificationNote = `Référence vérifiée dans le canon biblique — Vérifiez l'exactitude du texte dans la traduction ${params.translation} avant approbation.`;
        }
      }

      excludeKeys.add(parsed.normalizedKey);
      excludeDisplay.push(parsed.canonicalReference);
      chapterUsedSet.add(chapterKey);

      const verseLabel = parsed.verseEnd
        ? `${parsed.verseStart}-${parsed.verseEnd}`
        : String(parsed.verseStart);

      proposals.push({
        book: parsed.book.name,
        chapter: String(parsed.chapter),
        verse: verseLabel,
        reference: parsed.canonicalReference.slice(0, 120),
        text: finalText,
        translation: (params.translation || item.translation || 'Louis Segond 1910 (LSG)')
          .trim()
          .slice(0, 80),
        themeRelation: (item.themeRelation || '').trim().slice(0, 1000),
        verificationStatus,
        verificationNote,
        verifiedSourceName,
      });
    }
  };

  let modelUsed: string = modelsToTry[0] || GEMINI_PRIMARY_MODEL;
  let fallbackUsed = false;
  let partialFailure = false;
  let warningMessage: string | undefined;

  for (let idx = 0; idx < batchSizes.length; idx++) {
    const batchSize = batchSizes[idx];
    try {
      const batchRes = await generateVersesBatch(
        ai,
        modelsToTry,
        {
          year: params.year,
          theme: params.theme,
          baseVerseReference: params.baseVerseReference,
          baseVerseText: params.baseVerseText,
          spiritualOrientation: params.spiritualOrientation,
          translation: params.translation,
          batchSize,
          excludeReferences: excludeDisplay,
          includeBaseVerse: params.includeBaseVerse,
          allowSameChapter: params.allowSameChapter,
        },
        {
          diagnosticId,
          deadlineMs,
          attempts,
          sleepFn,
          nowFn,
        }
      );
      modelUsed = batchRes.modelUsed;
      if (batchRes.fallbackUsed) fallbackUsed = true;
      await processRawBatch(batchRes.items);
    } catch (err) {
      const classified = classifyGeminiError(err, diagnosticId);
      // If an earlier batch already produced valid verses, preserve them instead of discarding everything!
      if (proposals.length > 0) {
        partialFailure = true;
        warningMessage = `Génération partielle : ${proposals.length} verset(s) valide(s) ont été conservés avant l'interruption (${classified.errorCode} — ${classified.diagnosticId}).`;
        break;
      }
      throw classified;
    }
  }

  // Optional 1-shot top-up if invalid/duplicate filtering left us slightly short of requestedCount
  const remaining = params.requestedCount - proposals.length;
  if (!partialFailure && remaining > 0 && remaining <= 12 && deadlineMs - nowFn() > 12_000) {
    try {
      const topUpRes = await generateVersesBatch(
        ai,
        modelsToTry,
        {
          year: params.year,
          theme: params.theme,
          baseVerseReference: params.baseVerseReference,
          baseVerseText: params.baseVerseText,
          spiritualOrientation: params.spiritualOrientation,
          translation: params.translation,
          batchSize: Math.min(remaining + 2, 15),
          excludeReferences: excludeDisplay,
          includeBaseVerse: params.includeBaseVerse,
          allowSameChapter: params.allowSameChapter,
        },
        {
          diagnosticId,
          deadlineMs,
          attempts,
          sleepFn,
          nowFn,
        }
      );
      modelUsed = topUpRes.modelUsed;
      if (topUpRes.fallbackUsed) fallbackUsed = true;
      await processRawBatch(topUpRes.items);
    } catch {
      // Preserve valid proposals already generated
    }
  }

  const disclaimer = isLsg
    ? "Propositions générées par Gemini et contrôlées sur la référence canonique et le texte Louis Segond 1910. Aucun verset n'est intégré au tirage sans votre approbation explicite."
    : "Propositions générées par Gemini avec contrôle des références canoniques. Le texte de cette traduction doit être vérifié et approuvé manuellement avant d'intégrer le tirage.";

  return {
    proposals,
    requestedCount: params.requestedCount,
    generatedCount: proposals.length,
    verifiedCount,
    rejectedInvalidCount,
    model: modelUsed,
    fallbackUsed,
    diagnosticId,
    partialFailure,
    warningMessage,
    attemptsSummary: attempts,
    disclaimer,
  };
}

/**
 * Real server-side diagnostic test for Gemini.
 * Does NOT merely check env var presence: performs real model discovery + real minimal generateContent probes
 * on both primary (`gemini-4-hydrogen`) and fallback (`gemini-3.1-flash-lite`) models.
 * NEVER exposes or logs GEMINI_API_KEY.
 */
export async function runGeminiDiagnostic(
  runtime?: GeminiRuntimeOptions
): Promise<GeminiDiagnosticReport> {
  const diagnosticId = generateDiagnosticId();
  const testedAt = new Date().toISOString();
  const nowFn = runtime?.nowOverride ?? Date.now;
  const apiKeyPresent = Boolean(runtime?.aiClientOverride) || isGeminiConfigured();

  if (!apiKeyPresent) {
    const missingErr = new GeminiServiceError({
      message:
        "Clé API Gemini absente côté serveur. Ajoutez GEMINI_API_KEY dans Paramètres > Secrets sur Google AI Studio puis redémarrez le serveur.",
      status: 503,
      errorCode: 'MISSING_API_KEY',
      diagnosticId,
    });
    const rec = recordLastError(missingErr);
    const report: GeminiDiagnosticReport = {
      diagnosticId,
      testedAt,
      apiKeyPresent: false,
      connectivityOk: false,
      category: 'missing_key',
      summary: missingErr.message,
      primaryModel: {
        model: GEMINI_PRIMARY_MODEL,
        listedInCatalog: null,
        available: false,
        latencyMs: 0,
        errorCode: 'MISSING_API_KEY',
        httpStatus: 503,
        message: 'Non testé (clé API absente).',
      },
      fallbackModel: {
        model: GEMINI_FALLBACK_MODEL,
        listedInCatalog: null,
        available: false,
        latencyMs: 0,
        errorCode: 'MISSING_API_KEY',
        httpStatus: 503,
        message: 'Non testé (clé API absente).',
      },
      canGenerateTestResponse: false,
      discoveredVerifiedModels: [],
      lastError: rec,
    };
    lastDiagnosticReport = report;
    return report;
  }

  const ai: GeminiClientLike = runtime?.aiClientOverride ?? createGeminiClient();

  // 1. Live model catalog discovery
  const discovery = await discoverVerifiedModels(ai, {
    forceRefresh: true,
    diagnosticId,
    nowFn,
  });

  if (discovery.fatalError) {
    const rec = recordLastError(discovery.fatalError);
    const cat: GeminiDiagnosticCategory =
      discovery.fatalError.errorCode === 'INVALID_API_KEY'
        ? 'invalid_key'
        : discovery.fatalError.errorCode === 'PERMISSION_DENIED'
          ? 'project_forbidden'
          : 'api_unreachable';
    const report: GeminiDiagnosticReport = {
      diagnosticId,
      testedAt,
      apiKeyPresent: true,
      connectivityOk: false,
      category: cat,
      summary: discovery.fatalError.message,
      primaryModel: {
        model: GEMINI_PRIMARY_MODEL,
        listedInCatalog: false,
        available: false,
        latencyMs: 0,
        errorCode: discovery.fatalError.errorCode,
        httpStatus: discovery.fatalError.status,
        message: discovery.fatalError.message,
      },
      fallbackModel: {
        model: GEMINI_FALLBACK_MODEL,
        listedInCatalog: false,
        available: false,
        latencyMs: 0,
        errorCode: discovery.fatalError.errorCode,
        httpStatus: discovery.fatalError.status,
        message: discovery.fatalError.message,
      },
      canGenerateTestResponse: false,
      discoveredVerifiedModels: [],
      lastError: rec,
    };
    lastDiagnosticReport = report;
    return report;
  }

  const probeModel = async (modelName: VerifiedGeminiModel): Promise<GeminiModelProbeResult> => {
    const listedInCatalog = discovery.catalogChecked
      ? discovery.verifiedModels.includes(modelName)
      : null;
    const t0 = nowFn();
    try {
      const response = await callWithTimeout(
        () =>
          ai.models.generateContent({
            model: modelName,
            contents: 'Réponds uniquement par le mot OK.',
            config: {
              ...(modelName.startsWith('gemini-4-')
                ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } }
                : {}),
              maxOutputTokens: 16,
            },
          }),
        DIAGNOSTIC_CALL_TIMEOUT_MS,
        diagnosticId
      );
      const text = (response.text ?? '').trim();
      const latencyMs = nowFn() - t0;
      if (!text) {
        return {
          model: modelName,
          listedInCatalog,
          available: false,
          latencyMs,
          errorCode: 'INVALID_RESPONSE',
          httpStatus: 502,
          message: 'Réponse de test vide.',
        };
      }
      return {
        model: modelName,
        listedInCatalog,
        available: true,
        latencyMs,
        message: `Réponse de test valide reçue (${latencyMs} ms).`,
      };
    } catch (err) {
      const classified = classifyGeminiError(err, diagnosticId);
      recordLastError(classified, modelName);
      return {
        model: modelName,
        listedInCatalog,
        available: false,
        latencyMs: nowFn() - t0,
        errorCode: classified.errorCode,
        httpStatus: classified.status,
        message: classified.message,
      };
    }
  };

  // 2. Real minimal generateContent test on Primary & Fallback models
  const primaryResult = await probeModel(GEMINI_PRIMARY_MODEL);
  // If primary failed with 401/403, don't waste an extra call on fallback
  const fallbackResult: GeminiModelProbeResult =
    primaryResult.errorCode === 'INVALID_API_KEY' || primaryResult.errorCode === 'PERMISSION_DENIED'
      ? {
          model: GEMINI_FALLBACK_MODEL,
          listedInCatalog: discovery.catalogChecked
            ? discovery.verifiedModels.includes(GEMINI_FALLBACK_MODEL)
            : null,
          available: false,
          latencyMs: 0,
          errorCode: primaryResult.errorCode,
          httpStatus: primaryResult.httpStatus,
          message: 'Non testé suite au refus d’authentification/autorisation.',
        }
      : await probeModel(GEMINI_FALLBACK_MODEL);

  const canGenerateTestResponse = primaryResult.available || fallbackResult.available;
  const connectivityOk = canGenerateTestResponse || discovery.catalogChecked;

  let category: GeminiDiagnosticCategory = 'operational';
  let summary = '';

  if (primaryResult.available && fallbackResult.available) {
    category = 'operational';
    summary = `Service Gemini pleinement opérationnel. Modèle principal (${GEMINI_PRIMARY_MODEL}) et modèle de secours (${GEMINI_FALLBACK_MODEL}) validés par test réel.`;
  } else if (primaryResult.available) {
    category = 'operational';
    summary = `Modèle principal (${GEMINI_PRIMARY_MODEL}) opérationnel. Le modèle de secours (${GEMINI_FALLBACK_MODEL}) est actuellement indisponible (${fallbackResult.errorCode || 'erreur'}).`;
  } else if (fallbackResult.available) {
    category = 'operational';
    summary = `Modèle principal (${GEMINI_PRIMARY_MODEL}) indisponible (${primaryResult.errorCode || 'erreur'}), mais le modèle de secours (${GEMINI_FALLBACK_MODEL}) est opérationnel et prendra le relais automatiquement.`;
  } else {
    const primaryCode = primaryResult.errorCode;
    const fallbackCode = fallbackResult.errorCode;
    if (primaryCode === 'INVALID_API_KEY' || fallbackCode === 'INVALID_API_KEY') {
      category = 'invalid_key';
      summary = primaryResult.message || 'Clé API Gemini invalide (HTTP 401).';
    } else if (primaryCode === 'PERMISSION_DENIED' || fallbackCode === 'PERMISSION_DENIED') {
      category = 'project_forbidden';
      summary = primaryResult.message || 'Projet ou clé API non autorisé (HTTP 403).';
    } else if (primaryCode === 'QUOTA_EXCEEDED' || fallbackCode === 'QUOTA_EXCEEDED') {
      category = 'quota_exceeded';
      summary = primaryResult.message || 'Quota Gemini épuisé (HTTP 429).';
    } else if (primaryCode === 'MODEL_NOT_FOUND' && fallbackCode === 'MODEL_NOT_FOUND') {
      category = 'model_unavailable';
      summary = `Aucun des modèles configurés (${GEMINI_PRIMARY_MODEL}, ${GEMINI_FALLBACK_MODEL}) n'est disponible pour ce projet (HTTP 404).`;
    } else {
      category = 'api_unreachable';
      summary =
        primaryResult.message ||
        fallbackResult.message ||
        "L'API Google Gemini est actuellement inaccessible.";
    }
  }

  const report: GeminiDiagnosticReport = {
    diagnosticId,
    testedAt,
    apiKeyPresent: true,
    connectivityOk,
    category,
    summary,
    primaryModel: primaryResult,
    fallbackModel: fallbackResult,
    canGenerateTestResponse,
    discoveredVerifiedModels: discovery.verifiedModels,
    lastError: lastErrorRecord,
  };

  lastDiagnosticReport = report;
  return report;
}
