import { Router } from 'express';
import { listReceiptsDb, listRewardsDb, listSurveysDb } from '../db/sqliteDb.ts';
import { computeAnalyticsSummary } from '../../src/utils/analyticsEngine.ts';

export const analyticsRoutes = Router();

analyticsRoutes.get('/summary', (_req, res) => {
  const receipts = listReceiptsDb();
  const surveys = listSurveysDb();
  const rewards = listRewardsDb();
  const summary = computeAnalyticsSummary(receipts, surveys, rewards);
  res.json({ summary });
});
