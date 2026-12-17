import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { apiRouter } from './server/routes.ts';

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use('/api/profile/attachments', express.json({ limit: '4mb' }));
  app.use(express.json({ limit: '1mb' }));
  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'status' in err && (err as { status?: number }).status === 400) {
      res.status(400).json({ error: 'Invalid JSON request payload.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.json({ status: 'ok', service: 'skillmirror' });
  });

  app.use('/api', apiRouter);

  const isProd = process.env.NODE_ENV === 'production';
  const distDir = path.resolve(process.cwd(), 'dist');

  if (!isProd) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else if (fs.existsSync(distDir)) {
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const args = process.argv.slice(2);
  const portFlagIdx = args.indexOf('--port');
  const hostFlagIdx = args.indexOf('--host');
  const cliPort = portFlagIdx !== -1 ? Number(args[portFlagIdx + 1]) : NaN;
  const cliHost = hostFlagIdx !== -1 ? args[hostFlagIdx + 1] : undefined;

  const port = Number.isFinite(cliPort) && cliPort > 0 ? cliPort : Number(process.env.PORT) || 3000;
  const host = cliHost || '0.0.0.0';
  app.listen(port, host, () => {
    console.log(`SkillMirror server running on http://${host}:${port}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SkillMirror server:', err);
  process.exit(1);
});
