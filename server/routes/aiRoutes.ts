import { Router } from 'express';
import { getPreferencesDb, listReceiptsDb, listRewardsDb, listSurveysDb, logActivity } from '../db/sqliteDb.ts';
import {
  analyzePurchaseHistory,
  categorizeProducts,
  detectRewardOpportunities,
  extractReceiptData,
  identifySurveyInvitation,
  interpretSurveyQuestion,
} from '../services/geminiServer.ts';
import { computeAnalyticsSummary } from '../../src/utils/analyticsEngine.ts';

export const aiRoutes = Router();

function ensureGeminiAuthorized(): void {
  const prefs = getPreferencesDb();
  if (!prefs.geminiEnabled || prefs.localOcrOnly) {
    const err = new Error('Gemini AI processing is disabled by user privacy preferences.');
    (err as Error & { status?: number; code?: string }).status = 403;
    (err as Error & { status?: number; code?: string }).code = 'AI_DISABLED_BY_PRIVACY';
    throw err;
  }
}

function sendAiError(res: { status: (code: number) => { json: (body: unknown) => void } }, err: unknown) {
  const e = err as Error & { status?: number; code?: string };
  const status = e.status || 502;
  logActivity('ai', 'AI service notice', e.message || 'Gemini request failed', 'warning');
  res.status(status).json({
    error: {
      code: e.code || 'GEMINI_API_ERROR',
      message: e.message || 'Gemini AI request failed.',
      recoverySteps: [
        'Use Local OCR Only mode in Privacy & Settings to continue offline without AI.',
        'Verify GEMINI_API_KEY in AI Studio Secrets if AI extraction is desired.',
      ],
    },
  });
}

aiRoutes.post('/analyze-receipt', async (req, res) => {
  try {
    ensureGeminiAuthorized();
    const { ocrText = '', imageBase64, mimeType, qrUrl = null } = req.body || {};
    const [receiptData, surveyData] = await Promise.all([
      extractReceiptData({ ocrText, imageBase64, mimeType, qrUrl }),
      identifySurveyInvitation(ocrText, qrUrl),
    ]);
    res.json({ receiptData, surveyData });
  } catch (err) {
    sendAiError(res, err);
  }
});

aiRoutes.post('/analyze-question', async (req, res) => {
  try {
    ensureGeminiAuthorized();
    const { prompt, options } = req.body || {};
    if (!prompt || typeof prompt !== 'string') {
      res.status(400).json({
        error: {
          code: 'MISSING_PROMPT',
          message: 'Question prompt string is required.',
          recoverySteps: ['Provide a survey question string to interpret.'],
        },
      });
      return;
    }
    const interpretation = await interpretSurveyQuestion(prompt, Array.isArray(options) ? options : []);
    res.json({ interpretation });
  } catch (err) {
    sendAiError(res, err);
  }
});

aiRoutes.post('/categorize', async (req, res) => {
  try {
    ensureGeminiAuthorized();
    const { items } = req.body || {};
    if (!Array.isArray(items) || items.length === 0) {
      res.status(400).json({
        error: {
          code: 'MISSING_ITEMS',
          message: 'Provide an array of item names to categorize.',
          recoverySteps: ['Scan a receipt with line items first.'],
        },
      });
      return;
    }
    const result = await categorizeProducts(items.map(String));
    res.json(result);
  } catch (err) {
    sendAiError(res, err);
  }
});

aiRoutes.post('/insights', async (_req, res) => {
  try {
    ensureGeminiAuthorized();
    const receipts = listReceiptsDb();
    const surveys = listSurveysDb();
    const rewards = listRewardsDb();
    const summary = computeAnalyticsSummary(receipts, surveys, rewards);
    const [insights, opportunities] = await Promise.all([
      analyzePurchaseHistory(summary),
      detectRewardOpportunities({ surveys, rewards }),
    ]);
    res.json({ insights, opportunities });
  } catch (err) {
    sendAiError(res, err);
  }
});
