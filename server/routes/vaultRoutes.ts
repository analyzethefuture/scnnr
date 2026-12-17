import { Router } from 'express';
import type { PrivacyPreferences } from '../../src/types/receipt.ts';
import {
  getPreferencesDb,
  listActivityLogs,
  listProvidersDb,
  listReceiptsDb,
  listRewardsDb,
  listSurveysDb,
  logActivity,
  purgeAllDb,
  savePreferencesDb,
  saveProviderDb,
  saveReceiptDb,
  saveRewardDb,
} from '../db/sqliteDb.ts';
import { getCompanionCapabilities } from '../services/automationBridge.ts';

export const vaultRoutes = Router();

vaultRoutes.get('/status', (_req, res) => {
  const apiKey = process.env.GEMINI_API_KEY;
  const geminiKeyConfigured = Boolean(apiKey && apiKey !== 'MY_GEMINI_API_KEY');
  res.json({
    geminiKeyConfigured,
    companion: getCompanionCapabilities(),
    storageEngine: 'SQLite (node:sqlite) + Client IndexedDB AES-GCM',
  });
});

vaultRoutes.get('/preferences', (_req, res) => {
  res.json({ preferences: getPreferencesDb() });
});

vaultRoutes.put('/preferences', (req, res) => {
  const prefs = req.body as PrivacyPreferences;
  const saved = savePreferencesDb(prefs);
  logActivity('vault', 'Updated privacy preferences', `Gemini=${saved.geminiEnabled}, LocalOnly=${saved.localOcrOnly}`, 'ok');
  res.json({ preferences: saved });
});

vaultRoutes.get('/logs', (_req, res) => {
  res.json({ logs: listActivityLogs(120) });
});

vaultRoutes.get('/export', (_req, res) => {
  const bundle = {
    schemaVersion: 1,
    exportedAt: new Date().toISOString(),
    receipts: listReceiptsDb(),
    surveys: listSurveysDb(),
    rewards: listRewardsDb(),
    providers: listProvidersDb(),
    preferences: getPreferencesDb(),
  };
  logActivity('vault', 'Exported local vault backup', `${bundle.receipts.length} receipts exported`, 'ok');
  res.json(bundle);
});

vaultRoutes.post('/restore', (req, res) => {
  try {
    const bundle = req.body || {};
    if (!Array.isArray(bundle.receipts)) {
      res.status(400).json({
        error: {
          code: 'INVALID_BACKUP',
          message: 'Backup file is missing a valid receipts array.',
          recoverySteps: ['Select a valid SmartReceipt AI JSON backup file.'],
        },
      });
      return;
    }

    purgeAllDb();
    if (Array.isArray(bundle.providers)) {
      for (const p of bundle.providers) saveProviderDb(p);
    }
    for (const r of bundle.receipts) {
      saveReceiptDb(r);
    }
    if (Array.isArray(bundle.rewards)) {
      for (const rw of bundle.rewards) saveRewardDb(rw);
    }
    if (bundle.preferences) {
      savePreferencesDb(bundle.preferences);
    }
    logActivity('vault', 'Restored vault backup', `Restored ${bundle.receipts.length} receipts`, 'ok');
    res.json({ restored: true, receiptCount: bundle.receipts.length });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'RESTORE_FAILED',
        message: err instanceof Error ? err.message : 'Restore failed.',
        recoverySteps: ['Verify JSON backup integrity and retry.'],
      },
    });
  }
});

vaultRoutes.delete('/purge', (_req, res) => {
  purgeAllDb();
  res.json({ purged: true });
});
