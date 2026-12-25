import crypto from 'node:crypto';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';

dotenv.config();

const DEFAULT_PORT = 4000;
const DEFAULT_TTL_SECONDS = 300;
const MAX_SESSIONS = 10_000;
const MAX_OTP_ATTEMPTS = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const FAN_REGEX = /^\d{12,16}$/;
const OTP_REGEX = /^\d{4,8}$/;
const SESSION_ID_REGEX = /^fyd_[a-f0-9]{32}$/;

/**
 * Compute a fixed-length SHA-256 digest so comparisons do not leak length or bytes.
 */
function sha256Digest(value) {
  return crypto.createHash('sha256').update(String(value), 'utf8').digest();
}

function timingSafeEquals(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  return crypto.timingSafeEqual(sha256Digest(a), sha256Digest(b));
}

function maskFan(fan) {
  if (fan.length <= 4) return '*'.repeat(fan.length);
  return `${fan.slice(0, 2)}${'*'.repeat(fan.length - 6)}${fan.slice(-4)}`;
}

function escapePdfText(input) {
  return String(input)
    .replaceAll('\\', '\\\\')
    .replaceAll('(', '\\(')
    .replaceAll(')', '\\)')
    .replace(/[^\x20-\x7E]/g, ' ');
}

/**
 * Builds a minimal, standards-compliant PDF 1.4 document in pure Node.js.
 * Replace this helper's output with the real binary PDF Buffer returned by
 * your authorized upstream Fayda partner API in `fetchUpstreamPdf`.
 */
function buildPlaceholderPdfBuffer({ referenceId, maskedFan, maskedMobile, issuedAt }) {
  const lines = [
    'FAYDA PROXY API - SAMPLE DOCUMENT',
    '------------------------------------------------------------',
    'Status: Placeholder adapter response (not an official ID)',
    `Reference ID: ${referenceId}`,
    `FAN (masked): ${maskedFan}`,
    `Mobile (masked): ${maskedMobile}`,
    `Issued At (UTC): ${issuedAt}`,
    '',
    'Integration Note:',
    'Replace requestUpstreamOtp() and fetchUpstreamPdf() in',
    'server.js with your authorized Fayda partner credentials',
    'and signed upstream API calls to return the official PDF.',
  ];

  const streamOps = [
    'BT',
    '/F1 14 Tf',
    '54 740 Td',
    `(${escapePdfText(lines[0])}) Tj`,
    '/F1 10 Tf',
    '0 -22 Td',
    ...lines.slice(1).flatMap((line, idx) =>
      idx === 0 ? [`(${escapePdfText(line)}) Tj`] : ['0 -16 Td', `(${escapePdfText(line)}) Tj`]
    ),
    'ET',
  ].join('\n');

  const streamLength = Buffer.byteLength(streamOps, 'utf8');

  const objects = [
    '1 0 obj\n<< /Type /Catalog /Pages 2 0 R >>\nendobj\n',
    '2 0 obj\n<< /Type /Pages /Kids [3 0 R] /Count 1 >>\nendobj\n',
    '3 0 obj\n<< /Type /Page /Parent 2 0 R /MediaBox [0 0 612 792] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>\nendobj\n',
    `4 0 obj\n<< /Length ${streamLength} >>\nstream\n${streamOps}\nendstream\nendobj\n`,
    '5 0 obj\n<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>\nendobj\n',
  ];

  let body = '%PDF-1.4\n';
  const offsets = [0];

  for (const obj of objects) {
    offsets.push(Buffer.byteLength(body, 'utf8'));
    body += obj;
  }

  const xrefOffset = Buffer.byteLength(body, 'utf8');
  let xref = `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let i = 1; i <= objects.length; i += 1) {
    xref += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
  }

  const trailer = `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(body + xref + trailer, 'utf8');
}

/* ============================================================================
 * Fayda Upstream Adapter (Modular Boundary)
 * ============================================================================
 * Plug in authorized Fayda partner API credentials and signed requests here.
 * Keep all upstream secrets in environment variables (never hardcoded).
 */

/**
 * Initiates an OTP challenge with the upstream Fayda partner service.
 *
 * TODO: Replace the placeholder logic below with an authenticated HTTP call to
 *       your authorized Fayda partner OTP endpoint using:
 *       - process.env.FAYDA_UPSTREAM_BASE_URL
 *       - process.env.FAYDA_PARTNER_CLIENT_ID
 *       - process.env.FAYDA_PARTNER_CLIENT_SECRET
 *       - AbortSignal.timeout(Number(process.env.FAYDA_PARTNER_TIMEOUT_MS || 15000))
 *       Return `{ upstreamRef, maskedMobile }` (and optionally `expectedOtpHash`
 *       only if your adapter verifies OTP locally in sandbox mode).
 *
 * @param {{ fan: string }} params
 * @returns {Promise<{ upstreamRef: string, maskedMobile: string }>}
 */
export async function requestUpstreamOtp({ fan }) {
  // TODO: Implement signed upstream partner request to trigger OTP delivery.
  const suffix = fan.slice(-2);
  const upstreamRef = `up_${crypto.randomBytes(12).toString('hex')}`;
  const maskedMobile = `+251 9** *** *${suffix}`;

  return {
    upstreamRef,
    maskedMobile,
  };
}

/**
 * Verifies the OTP and retrieves the official binary PDF from upstream Fayda.
 *
 * TODO: Replace the placeholder logic below with an authenticated HTTP call to
 *       your authorized Fayda partner PDF endpoint, passing:
 *       - `upstreamRef` (or transaction ID returned by `requestUpstreamOtp`)
 *       - `otp` (never log raw OTP values)
 *       - Verify upstream HTTP status and `content-type: application/pdf`
 *       - Return `{ ok: true, pdfBuffer, filename }` on success, or
 *         `{ ok: false, reason }` when the OTP is rejected by upstream.
 *
 * @param {{ upstreamRef: string, fan: string, otp: string, maskedMobile: string }} params
 * @returns {Promise<{ ok: true, pdfBuffer: Buffer, filename: string } | { ok: false, reason: string }>}
 */
export async function fetchUpstreamPdf({ upstreamRef, fan, otp, maskedMobile }) {
  // TODO: Send `upstreamRef` and `otp` to your authorized partner endpoint
  //       and return the raw PDF bytes received from upstream.
  //       In sandbox adapter mode, any valid 4-8 digit OTP is accepted.
  if (!OTP_REGEX.test(otp)) {
    return { ok: false, reason: 'Invalid OTP format.' };
  }

  const referenceId = upstreamRef.slice(-10).toUpperCase();
  const pdfBuffer = buildPlaceholderPdfBuffer({
    referenceId,
    maskedFan: maskFan(fan),
    maskedMobile,
    issuedAt: new Date().toISOString(),
  });

  return {
    ok: true,
    pdfBuffer,
    filename: `fayda-id-${referenceId}.pdf`,
  };
}

/* ============================================================================
 * Account State, Auth Middleware & Route Factory
 * ============================================================================
 */

function parseAllowedOrigins(rawValue) {
  if (!rawValue || typeof rawValue !== 'string') return [];
  return rawValue
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
}

function createRateLimiter({ windowMs, maxRequests }) {
  const buckets = new Map();

  const cleanup = setInterval(() => {
    const now = Date.now();
    for (const [key, entry] of buckets.entries()) {
      if (now >= entry.resetAt) buckets.delete(key);
    }
  }, windowMs);
  cleanup.unref();

  return function rateLimit(req, res, next) {
    const key = req.ip || req.socket.remoteAddress || 'unknown';
    const now = Date.now();
    let entry = buckets.get(key);

    if (!entry || now >= entry.resetAt) {
      entry = { count: 0, resetAt: now + windowMs };
      buckets.set(key, entry);
    }

    entry.count += 1;
    const remaining = Math.max(0, maxRequests - entry.count);
    res.setHeader('X-RateLimit-Limit', String(maxRequests));
    res.setHeader('X-RateLimit-Remaining', String(remaining));

    if (entry.count > maxRequests) {
      const retryAfter = Math.ceil((entry.resetAt - now) / 1000);
      res.setHeader('Retry-After', String(retryAfter));
      return res.status(429).json({
        error: 'Too many requests. Please slow down and try again.',
        retry_after: retryAfter,
      });
    }

    return next();
  };
}

function parseInitialPlanConfig(env) {
  const rawPlan = String(env.FAYDA_PLAN || 'credits').trim().toLowerCase();
  const isUnlimited = rawPlan === 'unlimited';
  const parsedBalance = Number.parseInt(String(env.FAYDA_BALANCE ?? '10'), 10);
  const balance = Number.isFinite(parsedBalance) && parsedBalance >= 0 ? parsedBalance : 0;

  return {
    plan: isUnlimited ? 'unlimited' : 'credits',
    unlimited: isUnlimited,
    balance: isUnlimited ? null : balance,
  };
}

/**
 * Creates the Express Router containing `/health` and `/api/v1/*`.
 * Accepts optional hooks so host environments (like local preview harnesses)
 * can integrate cleanly without changing any standalone production behavior.
 */
export function createFaydaApiRouter(options = {}) {
  const router = express.Router();
  const env = options.env || process.env;
  const sessionTtlSeconds =
    Number.isFinite(Number(options.sessionTtlSeconds ?? env.SESSION_TTL_SECONDS)) &&
    Number(options.sessionTtlSeconds ?? env.SESSION_TTL_SECONDS) > 0
      ? Math.floor(Number(options.sessionTtlSeconds ?? env.SESSION_TTL_SECONDS))
      : DEFAULT_TTL_SECONDS;

  const account = options.accountState || parseInitialPlanConfig(env);
  const sessions = new Map();
  const startedAt = Date.now();
  const otpAdapter = options.requestUpstreamOtp || requestUpstreamOtp;
  const pdfAdapter = options.fetchUpstreamPdf || fetchUpstreamPdf;
  const allowedOrigins = parseAllowedOrigins(env.CORS_ALLOWED_ORIGINS);

  const sweepTimer = setInterval(() => {
    const now = Date.now();
    for (const [id, session] of sessions.entries()) {
      if (now >= session.expiresAt) {
        sessions.delete(id);
      }
    }
  }, 30_000);
  sweepTimer.unref();

  function getBalancePayload() {
    return {
      plan: account.plan,
      unlimited: account.unlimited,
      balance: account.unlimited ? null : account.balance,
    };
  }

  function hasAvailableCredit() {
    return account.unlimited || (typeof account.balance === 'number' && account.balance >= 1);
  }

  function pruneExpiredSessions() {
    const now = Date.now();
    for (const [id, session] of sessions.entries()) {
      if (now >= session.expiresAt) {
        sessions.delete(id);
      }
    }
  }

  function verifyApiKey(req, res, next) {
    if (typeof options.verifyBearerToken === 'function') {
      return options.verifyBearerToken(req, res, next);
    }

    const configuredKey = env.FAYDA_API_KEY;
    if (!configuredKey || typeof configuredKey !== 'string' || configuredKey.trim() === '') {
      return res.status(503).json({
        error: 'Server API key is not configured. Set FAYDA_API_KEY in environment variables.',
      });
    }

    const authHeader = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());
    if (!match) {
      return res.status(401).json({
        error: 'Missing or malformed Authorization header. Expected: Bearer <API_KEY>.',
      });
    }

    const suppliedKey = match[1].trim();
    if (!timingSafeEquals(suppliedKey, configuredKey.trim())) {
      return res.status(401).json({
        error: 'Invalid API key.',
      });
    }

    return next();
  }

  // Apply explicit origin-allowlist CORS (never wildcard * on authenticated routes)
  router.use((req, res, next) => {
    const origin = req.get('origin');
    if (origin && allowedOrigins.includes(origin)) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Vary', 'Origin');
      res.setHeader('Access-Control-Allow-Methods', 'GET,POST,OPTIONS');
      res.setHeader('Access-Control-Allow-Headers', 'Authorization,Content-Type');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Disposition,X-Credits-Remaining');
    }

    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');

    if (req.method === 'OPTIONS') {
      return res.status(204).end();
    }
    return next();
  });

  // Public health check for Render & UptimeRobot
  router.get('/health', (_req, res) => {
    pruneExpiredSessions();
    return res.status(200).json({
      status: 'ok',
      service: 'fayda-proxy-api',
      uptime_seconds: Math.floor((Date.now() - startedAt) / 1000),
      active_sessions: sessions.size,
      timestamp: new Date().toISOString(),
    });
  });

  const apiRateLimit = createRateLimiter({
    windowMs: RATE_LIMIT_WINDOW_MS,
    maxRequests: RATE_LIMIT_MAX_REQUESTS,
  });

  // Authenticated v1 API routes
  const v1 = express.Router();
  v1.use(apiRateLimit);
  v1.use(verifyApiKey);

  // GET /api/v1/balance -> { plan, unlimited, balance }
  v1.get('/balance', (_req, res) => {
    return res.status(200).json(getBalancePayload());
  });

  // POST /api/v1/otp -> { session_id, masked_mobile, expires_in }
  v1.post('/otp', async (req, res, next) => {
    try {
      const rawFan = req.body && typeof req.body.fan !== 'undefined' ? String(req.body.fan).trim() : '';

      if (!FAN_REGEX.test(rawFan)) {
        return res.status(400).json({
          error: 'Invalid FAN. Expected 12 to 16 numeric digits.',
        });
      }

      if (!hasAvailableCredit()) {
        return res.status(402).json({
          error: 'Insufficient balance to request an OTP.',
          ...getBalancePayload(),
        });
      }

      pruneExpiredSessions();
      if (sessions.size >= MAX_SESSIONS) {
        return res.status(503).json({
          error: 'Session capacity reached. Please retry shortly.',
        });
      }

      const { upstreamRef, maskedMobile } = await otpAdapter({ fan: rawFan });
      const sessionId = `fyd_${crypto.randomBytes(16).toString('hex')}`;
      const expiresAt = Date.now() + sessionTtlSeconds * 1000;

      sessions.set(sessionId, {
        fan: rawFan,
        upstreamRef,
        maskedMobile,
        expiresAt,
        attempts: 0,
        processing: false,
      });

      return res.status(200).json({
        session_id: sessionId,
        masked_mobile: maskedMobile,
        expires_in: sessionTtlSeconds,
      });
    } catch (err) {
      return next(err);
    }
  });

  // POST /api/v1/pdf -> binary application/pdf
  v1.post('/pdf', async (req, res, next) => {
    let lockedSession = null;

    try {
      const sessionId =
        req.body && typeof req.body.session_id === 'string' ? req.body.session_id.trim() : '';
      const otp =
        req.body && typeof req.body.otp !== 'undefined' ? String(req.body.otp).trim() : '';

      if (!SESSION_ID_REGEX.test(sessionId)) {
        return res.status(400).json({
          error: 'Invalid session_id format.',
        });
      }

      if (!OTP_REGEX.test(otp)) {
        return res.status(400).json({
          error: 'Invalid OTP. Expected 4 to 8 numeric digits.',
        });
      }

      const session = sessions.get(sessionId);
      if (!session) {
        return res.status(404).json({
          error: 'Session not found or already consumed.',
        });
      }

      if (Date.now() >= session.expiresAt) {
        sessions.delete(sessionId);
        return res.status(410).json({
          error: 'Session expired. Request a new OTP.',
        });
      }

      if (session.processing) {
        return res.status(409).json({
          error: 'Session verification is already in progress.',
        });
      }

      if (!hasAvailableCredit()) {
        return res.status(402).json({
          error: 'Insufficient balance to generate PDF.',
          ...getBalancePayload(),
        });
      }

      session.processing = true;
      lockedSession = session;

      const result = await pdfAdapter({
        upstreamRef: session.upstreamRef,
        fan: session.fan,
        otp,
        maskedMobile: session.maskedMobile,
      });

      if (!result || !result.ok) {
        session.attempts += 1;
        session.processing = false;
        lockedSession = null;

        if (session.attempts >= MAX_OTP_ATTEMPTS) {
          sessions.delete(sessionId);
          return res.status(429).json({
            error: 'Too many invalid OTP attempts. Session revoked; request a new OTP.',
          });
        }

        return res.status(422).json({
          error: (result && result.reason) || 'OTP verification failed.',
          attempts_remaining: MAX_OTP_ATTEMPTS - session.attempts,
        });
      }

      // Consume session atomically and deduct 1 credit only when plan is not unlimited
      sessions.delete(sessionId);
      lockedSession = null;

      if (!account.unlimited && typeof account.balance === 'number') {
        account.balance = Math.max(0, account.balance - 1);
      }

      const pdfBuffer = Buffer.isBuffer(result.pdfBuffer)
        ? result.pdfBuffer
        : Buffer.from(result.pdfBuffer);
      const safeFilename = String(result.filename || 'fayda-id.pdf').replace(
        /[^a-zA-Z0-9._-]/g,
        '-'
      );

      res.setHeader('Content-Type', 'application/pdf');
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
      res.setHeader('Content-Length', String(pdfBuffer.length));
      if (!account.unlimited && typeof account.balance === 'number') {
        res.setHeader('X-Credits-Remaining', String(account.balance));
      }

      return res.status(200).send(pdfBuffer);
    } catch (err) {
      if (lockedSession) {
        lockedSession.processing = false;
      }
      return next(err);
    }
  });

  router.use('/api/v1', v1);

  return router;
}

export function createApp(options = {}) {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  app.use(createFaydaApiRouter(options));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Endpoint not found.' });
  });

  // eslint-disable-next-line no-unused-vars
  app.use((err, _req, res, _next) => {
    if (err && err.type === 'entity.parse.failed') {
      return res.status(400).json({ error: 'Invalid JSON request body.' });
    }
    if (err && err.type === 'entity.too.large') {
      return res.status(413).json({ error: 'Request payload too large.' });
    }
    console.error('[fayda-proxy-api] Unhandled error:', err && err.message ? err.message : err);
    return res.status(500).json({ error: 'Internal server error.' });
  });

  return app;
}

const isMainModule =
  Boolean(process.argv[1]) && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);

if (isMainModule) {
  const port = Number(process.env.PORT) || DEFAULT_PORT;
  const app = createApp();

  app.listen(port, '0.0.0.0', () => {
    console.log(`fayda-proxy-api listening on port ${port}`);
  });
}
