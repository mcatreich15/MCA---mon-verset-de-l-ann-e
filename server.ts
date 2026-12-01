import 'dotenv/config';
import express from 'express';
import type { Request, Response, NextFunction } from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import {
  classifyGeminiError,
  GEMINI_PRIMARY_MODEL,
  generateAndVerifyVerses,
  generateDiagnosticId,
  getGeminiStatusSnapshot,
  runGeminiDiagnostic,
} from './src/server/geminiService.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// Load Firebase client config (public identifiers) for ID token verification via Identity Toolkit
const firebaseConfigPath = path.resolve(__dirname, 'firebase-applet-config.json');
let firebaseApiKey = '';
if (fs.existsSync(firebaseConfigPath)) {
  try {
    const raw = JSON.parse(fs.readFileSync(firebaseConfigPath, 'utf-8'));
    firebaseApiKey = typeof raw.apiKey === 'string' ? raw.apiKey : '';
  } catch {
    firebaseApiKey = '';
  }
}

// In-memory sliding window rate limiter (anti-abuse protection)
interface RateBucket {
  timestamps: number[];
}
const rateBuckets = new Map<string, RateBucket>();

function checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
  const now = Date.now();
  const bucket = rateBuckets.get(key) ?? { timestamps: [] };
  bucket.timestamps = bucket.timestamps.filter((t) => now - t < windowMs);
  if (bucket.timestamps.length >= maxRequests) {
    rateBuckets.set(key, bucket);
    return false;
  }
  bucket.timestamps.push(now);
  rateBuckets.set(key, bucket);
  return true;
}

// Per-admin in-flight concurrency lock preventing duplicate simultaneous Gemini generations
const activeGeminiGenerations = new Set<string>();

function getClientIp(req: Request): string {
  const xff = req.headers['x-forwarded-for'];
  if (typeof xff === 'string' && xff.length > 0) {
    return xff.split(',')[0].trim();
  }
  return req.socket.remoteAddress || 'unknown';
}

// Verify Firebase ID token using Firebase Auth Identity Toolkit REST API (no Admin IAM needed)
async function verifyFirebaseIdToken(
  req: Request
): Promise<
  | { ok: true; user: { uid: string; email: string; emailVerified: boolean } }
  | { ok: false; reason: string }
> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return { ok: false, reason: 'missing_authorization_header' };
  }
  const idToken = authHeader.slice(7).trim();
  if (!idToken) {
    return { ok: false, reason: 'empty_bearer_token' };
  }
  if (!firebaseApiKey) {
    return { ok: false, reason: 'missing_firebase_api_key' };
  }

  try {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 10_000);
    const resp = await fetch(
      `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(firebaseApiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ idToken }),
        signal: ctrl.signal,
      }
    );
    clearTimeout(timer);

    if (!resp.ok) {
      return { ok: false, reason: `identity_toolkit_http_${resp.status}` };
    }
    const data = (await resp.json()) as {
      users?: Array<{ localId?: string; email?: string; emailVerified?: boolean }>;
    };
    const user = data.users?.[0];
    if (!user?.localId || !user?.email) {
      return { ok: false, reason: 'user_not_found' };
    }
    if (!user.emailVerified) {
      return { ok: false, reason: 'email_not_verified' };
    }
    return {
      ok: true,
      user: {
        uid: user.localId,
        email: user.email,
        emailVerified: Boolean(user.emailVerified),
      },
    };
  } catch (err) {
    console.error(
      '[Auth Verify Error]',
      err instanceof Error ? err.message : 'unknown'
    );
    return { ok: false, reason: 'verification_network_error' };
  }
}

async function startServer() {
  const app = express();
  const PORT = Number(process.env.PORT) || 3000;

  app.set('trust proxy', 1);
  app.use(express.json({ limit: '1mb' }));

  app.get('/api/health', (_req: Request, res: Response) => {
    res.json({ ok: true });
  });

  // Anti-abuse check for public forms (rate-limit + honeypot)
  // Stricter anti-brute-force bucket for participant verse recovery verification
  app.post('/api/guard/check', (req: Request, res: Response) => {
    const { website, action } = req.body ?? {};
    if (typeof website === 'string' && website.trim().length > 0) {
      res.status(400).json({ ok: false, error: 'Soumission rejetée par la protection anti-bot.' });
      return;
    }
    const ip = getClientIp(req);
    const scope = typeof action === 'string' && action.trim() ? action.trim().slice(0, 64) : 'public';
    const isRecovery = scope.startsWith('recover_');
    const maxAttempts = isRecovery ? 6 : 40;
    const windowMs = isRecovery ? 15 * 60 * 1000 : 10 * 60 * 1000;

    const allowed = checkRateLimit(`${scope}:${ip}`, maxAttempts, windowMs);
    if (!allowed) {
      res.status(429).json({
        ok: false,
        error: isRecovery
          ? 'Trop de tentatives de vérification récentes. Veuillez patienter 15 minutes ou utiliser la vérification avec Google.'
          : 'Trop de tentatives récentes. Veuillez patienter quelques minutes avant de réessayer.',
      });
      return;
    }
    res.json({ ok: true });
  });

  // Server-side Gemini configuration & last diagnostic snapshot (Admin authenticated; NEVER returns the API key)
  app.get('/api/gemini/status', async (req: Request, res: Response) => {
    const authResult = await verifyFirebaseIdToken(req);
    if (!authResult.ok) {
      res.status(401).json({
        error: 'Authentification administrateur requise.',
        errorCode: 'AUTH_REQUIRED',
      });
      return;
    }

    const snapshot = getGeminiStatusSnapshot();
    res.json({
      ...snapshot,
      // Backward-compatible field
      model: snapshot.primaryModel,
    });
  });

  // Real server-side Gemini diagnostic endpoint (runs live model discovery + minimal generateContent test)
  app.post('/api/gemini/diagnose', async (req: Request, res: Response) => {
    const authResult = await verifyFirebaseIdToken(req);
    if (!authResult.ok) {
      res.status(401).json({
        error: 'Authentification administrateur requise pour lancer le diagnostic Gemini.',
        errorCode: 'AUTH_REQUIRED',
      });
      return;
    }

    const ip = getClientIp(req);
    if (!checkRateLimit(`gemini-diag:${authResult.user.uid}:${ip}`, 10, 5 * 60 * 1000)) {
      res.status(429).json({
        error: 'Trop de tests de diagnostic récents. Patientez quelques instants avant de relancer.',
        errorCode: 'RATE_LIMITED',
      });
      return;
    }

    try {
      const report = await runGeminiDiagnostic();
      console.info('[Gemini Diagnostic]', {
        diagnosticId: report.diagnosticId,
        category: report.category,
        primaryAvailable: report.primaryModel.available,
        fallbackAvailable: report.fallbackModel.available,
      });
      res.json(report);
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.error('[Gemini Diagnostic Error]', {
        diagnosticId: classified.diagnosticId,
        errorCode: classified.errorCode,
        status: classified.status,
      });
      res.status(classified.status).json({
        error: classified.message,
        errorCode: classified.errorCode,
        diagnosticId: classified.diagnosticId,
        httpStatus: classified.status,
      });
    }
  });

  // Server-side Gemini verse proposal endpoint (Admin authenticated + concurrency-locked)
  app.post('/api/gemini/propose-verses', async (req: Request, res: Response) => {
    const startMs = Date.now();
    const authResult = await verifyFirebaseIdToken(req);
    if (!authResult.ok) {
      console.warn('[Gemini Propose Auth Rejected]', { reason: authResult.reason });
      res.status(401).json({
        error:
          "Votre session administrateur n'a pas pu être vérifiée ou a expiré. Actualisez la page ou reconnectez-vous.",
        errorCode: 'AUTH_REQUIRED',
      });
      return;
    }
    const verifiedUser = authResult.user;

    // Prevent double-clicks / overlapping concurrent calls from the same administrator
    if (activeGeminiGenerations.has(verifiedUser.uid)) {
      res.status(409).json({
        error:
          'Une génération Gemini est déjà en cours pour votre session. Patientez jusqu’à la fin du traitement actuel.',
        errorCode: 'GENERATION_IN_PROGRESS',
        diagnosticId: generateDiagnosticId(),
        httpStatus: 409,
      });
      return;
    }

    const ip = getClientIp(req);
    if (!checkRateLimit(`gemini:${verifiedUser.uid}:${ip}`, 20, 10 * 60 * 1000)) {
      res.status(429).json({
        error: 'Limite temporaire atteinte pour la génération IA. Patientez quelques instants.',
        errorCode: 'RATE_LIMITED',
        diagnosticId: generateDiagnosticId(),
        httpStatus: 429,
      });
      return;
    }

    const {
      year = '',
      theme,
      baseVerseReference,
      baseVerseText = '',
      spiritualOrientation = '',
      translation = 'Louis Segond 1910 (LSG)',
      count = 10,
      existingReferences = [],
      includeBaseVerse = false,
      allowSameChapter = true,
    } = req.body ?? {};

    const allowedCounts = [10, 20, 30, 50, 100];
    const requestedCount = allowedCounts.includes(Number(count)) ? Number(count) : 10;

    if (
      typeof theme !== 'string' ||
      theme.trim().length < 3 ||
      typeof baseVerseReference !== 'string' ||
      baseVerseReference.trim().length < 3
    ) {
      res.status(400).json({
        error: 'Le thème annuel et la référence du verset de base sont requis.',
        errorCode: 'INVALID_INPUT',
        diagnosticId: generateDiagnosticId(),
        httpStatus: 400,
      });
      return;
    }

    activeGeminiGenerations.add(verifiedUser.uid);
    try {
      const output = await generateAndVerifyVerses({
        year: typeof year === 'string' ? year.trim() : '',
        theme: theme.trim(),
        baseVerseReference: baseVerseReference.trim(),
        baseVerseText: typeof baseVerseText === 'string' ? baseVerseText.trim() : '',
        spiritualOrientation:
          typeof spiritualOrientation === 'string' ? spiritualOrientation.trim() : '',
        translation:
          typeof translation === 'string' && translation.trim()
            ? translation.trim()
            : 'Louis Segond 1910 (LSG)',
        requestedCount,
        existingReferences: Array.isArray(existingReferences) ? existingReferences : [],
        includeBaseVerse: Boolean(includeBaseVerse),
        allowSameChapter: allowSameChapter !== false,
      });

      console.info('[Gemini Propose OK]', {
        diagnosticId: output.diagnosticId,
        model: output.model,
        fallbackUsed: output.fallbackUsed,
        partialFailure: output.partialFailure,
        requestedCount: output.requestedCount,
        generatedCount: output.generatedCount,
        verifiedCount: output.verifiedCount,
        rejectedInvalidCount: output.rejectedInvalidCount,
        durationMs: Date.now() - startMs,
      });

      res.json(output);
    } catch (err) {
      const classified = classifyGeminiError(err);
      console.error('[Gemini Propose Error]', {
        diagnosticId: classified.diagnosticId,
        primaryModel: GEMINI_PRIMARY_MODEL,
        errorCode: classified.errorCode,
        httpStatus: classified.status,
        durationMs: Date.now() - startMs,
        detail: err instanceof Error ? err.message.slice(0, 300) : 'unknown',
      });
      res.status(classified.status).json({
        error: classified.message,
        errorCode: classified.errorCode,
        diagnosticId: classified.diagnosticId,
        httpStatus: classified.status,
      });
    } finally {
      activeGeminiGenerations.delete(verifiedUser.uid);
    }
  });

  // Global API error handler
  app.use('/api', (err: Error, _req: Request, res: Response, _next: NextFunction) => {
    console.error('[API Error]', err.message);
    res.status(500).json({ error: 'Erreur interne du serveur.', errorCode: 'INTERNAL_ERROR' });
  });

  // Mount Vite middleware in dev or serve dist in production
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const indexHtmlPath = path.join(distDir, 'index.html');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      if (fs.existsSync(indexHtmlPath)) {
        res.sendFile(indexHtmlPath);
      } else {
        res.status(503).send('Build frontend introuvable (dist/index.html).');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`[MCA Server] Listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = (signal: string) => {
    console.log(`[MCA Server] Received ${signal}, closing gracefully...`);
    server.close(() => {
      process.exit(0);
    });
    setTimeout(() => process.exit(0), 5_000).unref();
  };

  process.on('SIGTERM', () => shutdown('SIGTERM'));
  process.on('SIGINT', () => shutdown('SIGINT'));
}

startServer().catch((err) => {
  console.error('[MCA Server Fatal]', err);
  process.exit(1);
});
