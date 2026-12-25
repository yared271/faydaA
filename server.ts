import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import dotenv from 'dotenv';
import express from 'express';
import type { NextFunction, Request, Response } from 'express';
import { createFaydaApiRouter } from './fayda-proxy-api/server.js';

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PROJECT_DIR = path.resolve(__dirname, 'fayda-proxy-api');
const ALLOWED_FILES = ['package.json', 'server.js', '.env.example', 'README.md'] as const;
const PORT = Number(process.env.PORT) || 3000;

interface AccountState {
  plan: 'unlimited' | 'credits';
  unlimited: boolean;
  balance: number | null;
}

interface PreviewCredential {
  salt: Buffer;
  hash: Buffer;
}

function sha256Digest(value: string): Buffer {
  return crypto.createHash('sha256').update(value, 'utf8').digest();
}

function parseEnvPlan(): AccountState {
  const rawPlan = String(process.env.FAYDA_PLAN || 'credits').trim().toLowerCase();
  const isUnlimited = rawPlan === 'unlimited';
  const parsed = Number.parseInt(String(process.env.FAYDA_BALANCE ?? '10'), 10);
  const balance = Number.isFinite(parsed) && parsed >= 0 ? parsed : 10;

  return {
    plan: isUnlimited ? 'unlimited' : 'credits',
    unlimited: isUnlimited,
    balance: isUnlimited ? null : balance,
  };
}

function hasEnvApiKey(): boolean {
  return typeof process.env.FAYDA_API_KEY === 'string' && process.env.FAYDA_API_KEY.trim().length > 0;
}

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '16kb' }));

  const accountState: AccountState = parseEnvPlan();
  let previewCredential: PreviewCredential | null = null;

  function verifyBearerToken(req: Request, res: Response, next: NextFunction) {
    const authHeader = req.get('authorization') || '';
    const match = /^Bearer\s+(.+)$/i.exec(authHeader.trim());

    if (hasEnvApiKey()) {
      if (!match) {
        res.status(401).json({
          error: 'Missing or malformed Authorization header. Expected: Bearer <API_KEY>.',
        });
        return;
      }
      const supplied = match[1].trim();
      const configured = (process.env.FAYDA_API_KEY || '').trim();
      if (!crypto.timingSafeEqual(sha256Digest(supplied), sha256Digest(configured))) {
        res.status(401).json({ error: 'Invalid API key.' });
        return;
      }
      next();
      return;
    }

    if (!previewCredential) {
      res.status(503).json({
        error: 'Server API key is not configured. Claim a temporary preview key or set FAYDA_API_KEY.',
      });
      return;
    }

    if (!match) {
      res.status(401).json({
        error: 'Missing or malformed Authorization header. Expected: Bearer <API_KEY>.',
      });
      return;
    }

    const supplied = match[1].trim();
    const derived = crypto.scryptSync(supplied, previewCredential.salt, 64);
    if (!crypto.timingSafeEqual(derived, previewCredential.hash)) {
      res.status(401).json({ error: 'Invalid API key.' });
      return;
    }

    next();
  }

  // Preview key status (never returns keys or hashes)
  app.get('/api/preview/status', (_req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (hasEnvApiKey()) {
      res.json({ configured: true, source: 'env' });
      return;
    }
    if (previewCredential) {
      res.json({ configured: true, source: 'preview' });
      return;
    }
    res.json({ configured: false, source: 'none' });
  });

  // One-time preview key claim when FAYDA_API_KEY is unset
  app.post('/api/preview/setup', (req: Request, res: Response) => {
    res.setHeader('Cache-Control', 'no-store');
    if (hasEnvApiKey()) {
      res.status(409).json({
        error: 'FAYDA_API_KEY is already configured via environment variables.',
      });
      return;
    }
    if (previewCredential) {
      res.status(409).json({
        error: 'Preview API key has already been initialized for this session.',
      });
      return;
    }

    const apiKey = typeof req.body?.apiKey === 'string' ? req.body.apiKey.trim() : '';
    const plan = req.body?.plan === 'unlimited' ? 'unlimited' : 'credits';
    const rawBalance = Number.parseInt(String(req.body?.balance ?? 25), 10);

    if (apiKey.length < 8 || apiKey.length > 128) {
      res.status(400).json({ error: 'Choose an API key between 8 and 128 characters.' });
      return;
    }

    if (plan === 'credits' && (!Number.isFinite(rawBalance) || rawBalance < 0 || rawBalance > 100000)) {
      res.status(400).json({ error: 'Starting balance must be an integer between 0 and 100,000.' });
      return;
    }

    const salt = crypto.randomBytes(16);
    const hash = crypto.scryptSync(apiKey, salt, 64);
    previewCredential = { salt, hash };

    accountState.plan = plan;
    accountState.unlimited = plan === 'unlimited';
    accountState.balance = plan === 'unlimited' ? null : rawBalance;

    res.status(201).json({
      configured: true,
      source: 'preview',
      plan: accountState.plan,
      unlimited: accountState.unlimited,
      balance: accountState.balance,
    });
  });

  // Serve real standalone Render project files with strict allowlist & path confinement
  app.get('/api/project-files', async (_req: Request, res: Response) => {
    try {
      res.setHeader('Cache-Control', 'no-store');
      const files = await Promise.all(
        ALLOWED_FILES.map(async (name) => {
          const resolved = path.resolve(PROJECT_DIR, name);
          if (!resolved.startsWith(PROJECT_DIR + path.sep)) {
            throw new Error('Path outside project directory');
          }
          const content = await fs.readFile(resolved, 'utf8');
          const stat = await fs.stat(resolved);
          return {
            name,
            path: `fayda-proxy-api/${name}`,
            size: stat.size,
            content,
          };
        })
      );
      res.json({ project: 'fayda-proxy-api', files });
    } catch {
      res.status(500).json({ error: 'Failed to read project files.' });
    }
  });

  // Mount the exact standalone fayda-proxy-api Express router
  app.use(
    createFaydaApiRouter({
      accountState,
      verifyBearerToken,
    })
  );

  // Return JSON 404 for unknown API paths
  app.use('/api', (_req: Request, res: Response) => {
    res.status(404).json({ error: 'API endpoint not found.' });
  });

  // Frontend middleware (Vite in dev, static dist in production)
  if (process.env.NODE_ENV === 'production') {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req: Request, res: Response) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.use((err: { type?: string }, _req: Request, res: Response, _next: NextFunction) => {
    if (err && err.type === 'entity.parse.failed') {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    res.status(500).json({ error: 'Internal server error.' });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`fayda-proxy-api workspace listening on port ${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
