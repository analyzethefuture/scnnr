import 'dotenv/config';
import express from 'express';
import path from 'node:path';
import fs from 'node:fs';
import { getDb } from './server/db/sqliteDb.ts';
import { receiptRoutes } from './server/routes/receiptRoutes.ts';
import { aiRoutes } from './server/routes/aiRoutes.ts';
import { surveyRoutes } from './server/routes/surveyRoutes.ts';
import { rewardRoutes } from './server/routes/rewardRoutes.ts';
import { analyticsRoutes } from './server/routes/analyticsRoutes.ts';
import { vaultRoutes } from './server/routes/vaultRoutes.ts';
import { renderSimulatedSurveyHtml } from './server/services/automationBridge.ts';

async function startServer() {
  // Initialize SQLite database & run migrations
  getDb();

  const app = express();
  const PORT = Number(process.env.PORT || 3000);

  app.use(express.json({ limit: '20mb' }));
  app.use(express.urlencoded({ extended: true, limit: '20mb' }));

  // Internal API routes
  app.use('/api/receipts', receiptRoutes);
  app.use('/api/ai', aiRoutes);
  app.use('/api/surveys', surveyRoutes);
  app.use('/api/rewards', rewardRoutes);
  app.use('/api/analytics', analyticsRoutes);
  app.use('/api/vault', vaultRoutes);

  // Simulated local survey sandbox HTML pages (safe for testing & demo)
  app.get('/survey-sandbox/:slug', (req, res) => {
    const code = typeof req.query.code === 'string' ? req.query.code : '';
    res.type('html').send(renderSimulatedSurveyHtml(req.params.slug, code));
  });

  const isProd = process.env.NODE_ENV === 'production' && fs.existsSync(path.resolve(process.cwd(), 'dist'));

  if (isProd) {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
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

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`SmartReceipt AI server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start SmartReceipt AI server:', err);
  process.exit(1);
});
