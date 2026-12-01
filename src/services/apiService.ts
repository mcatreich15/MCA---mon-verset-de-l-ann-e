import { GeminiVerseProposal } from '../types';

export class ApiServiceError extends Error {
  status: number;
  errorCode: string;
  diagnosticId?: string;

  constructor(message: string, status: number, errorCode: string, diagnosticId?: string) {
    super(message);
    this.name = 'ApiServiceError';
    this.status = status;
    this.errorCode = errorCode;
    this.diagnosticId = diagnosticId;
  }
}

export async function checkPublicGuard(websiteHoneypot: string, action: string): Promise<void> {
  const res = await fetch('/api/guard/check', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ website: websiteHoneypot, action }),
  });
  const data = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
  if (!res.ok || !data.ok) {
    throw new Error(data.error || 'Vérification anti-abus refusée.');
  }
}

export interface GeminiErrorRecord {
  diagnosticId: string;
  timestamp: string;
  errorCode: string;
  httpStatus: number;
  message: string;
  model?: string;
}

export interface GeminiModelProbeResult {
  model: string;
  listedInCatalog: boolean | null;
  available: boolean;
  latencyMs: number;
  errorCode?: string;
  httpStatus?: number;
  message?: string;
}

export interface GeminiDiagnosticReport {
  diagnosticId: string;
  testedAt: string;
  apiKeyPresent: boolean;
  connectivityOk: boolean;
  category:
    | 'operational'
    | 'missing_key'
    | 'invalid_key'
    | 'project_forbidden'
    | 'quota_exceeded'
    | 'model_unavailable'
    | 'api_unreachable';
  summary: string;
  primaryModel: GeminiModelProbeResult;
  fallbackModel: GeminiModelProbeResult;
  canGenerateTestResponse: boolean;
  discoveredVerifiedModels: string[];
  lastError: GeminiErrorRecord | null;
}

export interface GeminiStatusResponse {
  configured: boolean;
  model: string;
  primaryModel: string;
  fallbackModel: string;
  lastDiagnostic: GeminiDiagnosticReport | null;
  lastError: GeminiErrorRecord | null;
}

export async function getGeminiStatus(
  getIdToken: (forceRefresh?: boolean) => Promise<string>
): Promise<GeminiStatusResponse> {
  const fetchOnce = async (forceRefresh: boolean) => {
    const token = await getIdToken(forceRefresh);
    return fetch('/api/gemini/status', {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
      },
    });
  };

  let res = await fetchOnce(false);
  if (res.status === 401) {
    res = await fetchOnce(true);
  }

  const data = (await res.json().catch(() => ({}))) as Partial<GeminiStatusResponse> & {
    error?: string;
    errorCode?: string;
    diagnosticId?: string;
  };
  if (!res.ok) {
    throw new ApiServiceError(
      data.error || `Impossible de vérifier l'état de Gemini (HTTP ${res.status}).`,
      res.status,
      data.errorCode || 'STATUS_ERROR',
      data.diagnosticId
    );
  }
  return {
    configured: Boolean(data.configured),
    model: data.primaryModel || data.model || '',
    primaryModel: data.primaryModel || data.model || '',
    fallbackModel: data.fallbackModel || '',
    lastDiagnostic: data.lastDiagnostic ?? null,
    lastError: data.lastError ?? null,
  };
}

export async function runGeminiDiagnostic(
  getIdToken: (forceRefresh?: boolean) => Promise<string>
): Promise<GeminiDiagnosticReport> {
  const executeCall = async (forceRefresh: boolean) => {
    const token = await getIdToken(forceRefresh);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 45_000);

    try {
      return await fetch('/api/gemini/diagnose', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        signal: controller.signal,
      });
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiServiceError(
          'Le test de diagnostic Gemini a dépassé le délai maximal de réponse.',
          504,
          'CLIENT_TIMEOUT'
        );
      }
      throw new ApiServiceError(
        'Connexion impossible au serveur MCA pour le diagnostic Gemini.',
        0,
        'NETWORK_ERROR'
      );
    } finally {
      window.clearTimeout(timer);
    }
  };

  let res = await executeCall(false);
  if (res.status === 401) {
    res = await executeCall(true);
  }

  const data = (await res.json().catch(() => ({}))) as Partial<GeminiDiagnosticReport> & {
    error?: string;
    errorCode?: string;
    diagnosticId?: string;
  };

  if (!res.ok) {
    throw new ApiServiceError(
      data.error || `Erreur lors du diagnostic Gemini (HTTP ${res.status}).`,
      res.status,
      data.errorCode || `HTTP_${res.status}`,
      data.diagnosticId
    );
  }

  return data as GeminiDiagnosticReport;
}

export interface GeminiProposalRequestPayload {
  year?: string;
  theme: string;
  baseVerseReference: string;
  baseVerseText: string;
  spiritualOrientation?: string;
  translation: string;
  count: 10 | 20 | 30 | 50 | 100;
  existingReferences: string[];
  includeBaseVerse?: boolean;
  allowSameChapter?: boolean;
}

export interface GeminiProposalResponse {
  proposals: GeminiVerseProposal[];
  requestedCount: number;
  generatedCount: number;
  verifiedCount: number;
  rejectedInvalidCount: number;
  model: string;
  fallbackUsed?: boolean;
  diagnosticId?: string;
  partialFailure?: boolean;
  warningMessage?: string;
  disclaimer: string;
}

export async function requestGeminiVerseProposals(
  getIdToken: (forceRefresh?: boolean) => Promise<string>,
  payload: GeminiProposalRequestPayload
): Promise<GeminiProposalResponse> {
  const executeCall = async (forceRefresh: boolean) => {
    const token = await getIdToken(forceRefresh);
    const controller = new AbortController();
    const timeoutMs = payload.count >= 50 ? 155_000 : 95_000;
    const timer = window.setTimeout(() => controller.abort(), timeoutMs);

    try {
      const res = await fetch('/api/gemini/propose-verses', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      return res;
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') {
        throw new ApiServiceError(
          "La requête de génération IA a dépassé le délai d'attente. Essayez avec 10 ou 20 versets, puis relancez.",
          504,
          'CLIENT_TIMEOUT'
        );
      }
      throw new ApiServiceError(
        'Connexion impossible au serveur MCA. Vérifiez votre connexion Internet et réessayez.',
        0,
        'NETWORK_ERROR'
      );
    } finally {
      window.clearTimeout(timer);
    }
  };

  let res = await executeCall(false);
  // Automatic one-time retry with forced Firebase ID token refresh on 401 (admin session token)
  if (res.status === 401) {
    res = await executeCall(true);
  }

  let data: Record<string, unknown> = {};
  try {
    data = (await res.json()) as Record<string, unknown>;
  } catch {
    throw new ApiServiceError(
      `Réponse serveur invalide (HTTP ${res.status}). Vérifiez que le serveur backend fonctionne correctement.`,
      res.status,
      'INVALID_SERVER_RESPONSE'
    );
  }

  if (!res.ok) {
    const message =
      typeof data.error === 'string' && data.error.trim()
        ? data.error
        : `Erreur lors de la génération IA (HTTP ${res.status}).`;
    const code = typeof data.errorCode === 'string' ? data.errorCode : `HTTP_${res.status}`;
    const diagnosticId = typeof data.diagnosticId === 'string' ? data.diagnosticId : undefined;
    throw new ApiServiceError(message, res.status, code, diagnosticId);
  }

  if (!Array.isArray(data.proposals)) {
    throw new ApiServiceError(
      "Le serveur n'a pas renvoyé de liste de versets valide.",
      502,
      'INVALID_RESPONSE'
    );
  }

  return data as unknown as GeminiProposalResponse;
}
