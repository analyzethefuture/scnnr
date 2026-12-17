import React, { useRef, useState } from 'react';
import {
  Download,
  Moon,
  ShieldAlert,
  Sun,
  Trash2,
  Upload,
} from 'lucide-react';
import type { ActivityLogEntry, PrivacyPreferences } from '../types/receipt';
import { localVaultDb, type VaultBackupBundle } from '../database/database';

interface SettingsProps {
  preferences: PrivacyPreferences;
  logs: ActivityLogEntry[];
  geminiKeyConfigured: boolean;
  companionAvailable: boolean;
  onUpdatePreferences: (next: PrivacyPreferences) => Promise<void>;
  onRefresh: () => Promise<void>;
}

export const Settings: React.FC<SettingsProps> = ({
  preferences,
  logs,
  geminiKeyConfigured,
  companionAvailable,
  onUpdatePreferences,
  onRefresh,
}) => {
  const restoreRef = useRef<HTMLInputElement | null>(null);
  const [confirmPurge, setConfirmPurge] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const togglePref = async (key: keyof PrivacyPreferences, value: boolean | number | string) => {
    const next: PrivacyPreferences = { ...preferences, [key]: value };
    if (key === 'localOcrOnly' && value === true) {
      next.geminiEnabled = false;
    }
    if (key === 'geminiEnabled' && value === true) {
      next.localOcrOnly = false;
    }
    await onUpdatePreferences(next);
  };

  const handleExportVault = async () => {
    const bundle = await localVaultDb.exportVault();
    const blob = new Blob([JSON.stringify(bundle, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartreceipt-vault-backup-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setStatusNotice(`Exported ${bundle.receipts.length} receipt(s) to local JSON backup.`);
  };

  const handleRestoreVault = async (file: File | undefined) => {
    if (!file) return;
    try {
      const text = await file.text();
      const bundle = JSON.parse(text) as VaultBackupBundle;
      await localVaultDb.restoreVault(bundle);
      await onRefresh();
      setStatusNotice(`Restored ${bundle.receipts?.length || 0} receipt(s) from backup.`);
    } catch (err) {
      setStatusNotice(err instanceof Error ? err.message : 'Failed to restore backup file.');
    }
  };

  const handlePurgeAll = async () => {
    await localVaultDb.purgeAllLocalData();
    setConfirmPurge(false);
    await onRefresh();
    setStatusNotice('All local receipts, surveys, rewards, encrypted images, and logs permanently deleted.');
  };

  return (
    <div className="space-y-6">
      {statusNotice && (
        <div
          role="status"
          className="rounded-lg border border-teal-200 bg-teal-50 p-3.5 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-200"
        >
          {statusNotice}
        </div>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        {/* Privacy Control Center */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Privacy &amp; AI Control Center
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Receipts are stored strictly on this device. Enabling Gemini AI sends only the selected
              receipt image/text to Google&apos;s Gemini API through your server endpoint.
            </p>
          </div>

          <div className="space-y-4 text-sm">
            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Enable Gemini AI Extraction
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {geminiKeyConfigured
                    ? 'Server Gemini integration ready (zero browser key exposure).'
                    : 'Server GEMINI_API_KEY not configured; Local OCR fallback remains active.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences.geminiEnabled}
                onChange={(e) => void togglePref('geminiEnabled', e.target.checked)}
                className="mt-1 h-4 w-4 accent-teal-700"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Local OCR Only Mode
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Processes receipts 100% offline with Tesseract.js and ZXing QR decoding.
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences.localOcrOnly}
                onChange={(e) => void togglePref('localOcrOnly', e.target.checked)}
                className="mt-1 h-4 w-4 accent-teal-700"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Encrypt Stored Receipt Images (AES-GCM-256)
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Encrypts receipt photos in IndexedDB before persisting locally.
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences.encryptLocalImages}
                onChange={(e) => void togglePref('encryptLocalImages', e.target.checked)}
                className="mt-1 h-4 w-4 accent-teal-700"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Enable Survey Automation Companion
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  {companionAvailable
                    ? 'Desktop headless Chromium companion detected for supported sandboxes.'
                    : 'Sandbox HTTP runner active; external sites use manual browser handoff.'}
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences.browserAutomationEnabled}
                onChange={(e) => void togglePref('browserAutomationEnabled', e.target.checked)}
                className="mt-1 h-4 w-4 accent-teal-700"
              />
            </label>

            <label className="flex items-start justify-between gap-4 cursor-pointer">
              <div>
                <span className="font-medium text-slate-900 dark:text-slate-100">
                  Require Explicit Submission Approval
                </span>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Always require per-survey user review and checkbox authorization before submission.
                </p>
              </div>
              <input
                type="checkbox"
                checked={preferences.requireExplicitSubmissionApproval}
                onChange={(e) =>
                  void togglePref('requireExplicitSubmissionApproval', e.target.checked)
                }
                className="mt-1 h-4 w-4 accent-teal-700"
              />
            </label>
          </div>
        </section>

        {/* Appearance, Currency & Vault Backup / Purge */}
        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="space-y-4">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Display &amp; Regional Defaults
            </h2>
            <div className="flex items-center justify-between">
              <span className="text-sm text-slate-700 dark:text-slate-300">Theme Mode</span>
              <button
                type="button"
                onClick={() => void togglePref('darkMode', !preferences.darkMode)}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                {preferences.darkMode ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
                {preferences.darkMode ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
              </button>
            </div>

            <label className="flex items-center justify-between text-sm">
              <span className="text-slate-700 dark:text-slate-300">Default Currency</span>
              <select
                value={preferences.defaultCurrency}
                onChange={(e) => void togglePref('defaultCurrency', e.target.value)}
                className="rounded-lg border border-slate-200 bg-white px-3 py-1.5 font-mono text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
              >
                <option value="USD">USD</option>
                <option value="CAD">CAD</option>
                <option value="EUR">EUR</option>
                <option value="GBP">GBP</option>
              </select>
            </label>
          </div>

          <div className="border-t border-slate-100 pt-5 space-y-3 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Local Backup &amp; Permanent Deletion
            </h3>
            <div className="flex flex-wrap gap-3">
              <button
                type="button"
                onClick={() => void handleExportVault()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Download className="h-4 w-4" />
                Export All Records (JSON)
              </button>

              <input
                ref={restoreRef}
                type="file"
                accept=".json,application/json"
                className="hidden"
                onChange={(e) => void handleRestoreVault(e.target.files?.[0])}
              />
              <button
                type="button"
                onClick={() => restoreRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <Upload className="h-4 w-4" />
                Restore Backup
              </button>
            </div>

            <div className="pt-2">
              {!confirmPurge ? (
                <button
                  type="button"
                  onClick={() => setConfirmPurge(true)}
                  className="inline-flex items-center gap-2 rounded-lg border border-red-200 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
                >
                  <Trash2 className="h-4 w-4" />
                  Delete All Local Records
                </button>
              ) : (
                <div className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs space-y-2 dark:border-red-900 dark:bg-red-950/40">
                  <p className="flex items-center gap-1.5 font-semibold text-red-800 dark:text-red-200">
                    <ShieldAlert className="h-4 w-4" />
                    Permanently erase SQLite vault, IndexedDB cache, and encryption keys?
                  </p>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() => void handlePurgeAll()}
                      className="rounded bg-red-700 px-3 py-1.5 font-semibold text-white hover:bg-red-800"
                    >
                      Confirm Permanent Delete
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmPurge(false)}
                      className="rounded border border-slate-300 bg-white px-3 py-1.5 font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Local Activity Log (No Sensitive Payloads) */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          Local Vault Activity Log
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Records operational milestones locally without storing API keys or personal payment details.
        </p>
        <div className="mt-4 max-h-64 overflow-y-auto divide-y divide-slate-100 text-xs dark:divide-slate-800">
          {logs.length === 0 ? (
            <p className="py-4 text-slate-400">No logged events yet.</p>
          ) : (
            logs.slice(0, 30).map((log) => (
              <div key={log.id} className="flex flex-wrap items-center justify-between gap-2 py-2.5">
                <div>
                  <span className="font-medium text-slate-900 dark:text-slate-100">
                    {log.action}
                  </span>{' '}
                  <span className="text-slate-500 dark:text-slate-400">· {log.detail}</span>
                </div>
                <span className="font-mono text-slate-400 tabular-nums">
                  {log.timestamp.replace('T', ' ').slice(0, 19)}
                </span>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
};
