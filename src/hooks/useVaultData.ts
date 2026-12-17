import { useCallback, useEffect, useState } from 'react';
import type {
  ActivityLogEntry,
  AnalyticsSummary,
  PrivacyPreferences,
  ProviderRegistryEntry,
  ReceiptRecord,
  RewardRecord,
  SurveyInvitation,
} from '../types/receipt';
import { DEFAULT_PREFERENCES, localVaultDb } from '../database/database';
import { computeAnalyticsSummary } from '../utils/analyticsEngine';

export interface VaultState {
  loading: boolean;
  receipts: ReceiptRecord[];
  surveys: SurveyInvitation[];
  rewards: RewardRecord[];
  providers: ProviderRegistryEntry[];
  preferences: PrivacyPreferences;
  logs: ActivityLogEntry[];
  summary: AnalyticsSummary;
  geminiKeyConfigured: boolean;
  companionAvailable: boolean;
}

export function useVaultData() {
  const [loading, setLoading] = useState(true);
  const [receipts, setReceipts] = useState<ReceiptRecord[]>([]);
  const [surveys, setSurveys] = useState<SurveyInvitation[]>([]);
  const [rewards, setRewards] = useState<RewardRecord[]>([]);
  const [providers, setProviders] = useState<ProviderRegistryEntry[]>([]);
  const [preferences, setPreferences] = useState<PrivacyPreferences>(DEFAULT_PREFERENCES);
  const [logs, setLogs] = useState<ActivityLogEntry[]>([]);
  const [geminiKeyConfigured, setGeminiKeyConfigured] = useState(false);
  const [companionAvailable, setCompanionAvailable] = useState(false);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const [rcpts, srvs, rwds, provs, prefs, actLogs] = await Promise.all([
        localVaultDb.listReceipts(),
        localVaultDb.listSurveys(),
        localVaultDb.listRewards(),
        localVaultDb.getProviders(),
        localVaultDb.getPreferences(),
        localVaultDb.listActivityLogs(),
      ]);

      setReceipts(rcpts);
      setSurveys(srvs);
      setRewards(rwds);
      setProviders(provs);
      setPreferences(prefs);
      setLogs(actLogs);

      try {
        const statusRes = await fetch('/api/vault/status');
        if (statusRes.ok) {
          const st = await statusRes.json();
          setGeminiKeyConfigured(Boolean(st.geminiKeyConfigured));
          setCompanionAvailable(Boolean(st.companion?.chromiumAvailable));
        }
      } catch {
        // Offline
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  useEffect(() => {
    if (preferences.darkMode) {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [preferences.darkMode]);

  const updatePreferences = useCallback(async (next: PrivacyPreferences) => {
    setPreferences(next);
    await localVaultDb.savePreferences(next);
  }, []);

  const summary = computeAnalyticsSummary(receipts, surveys, rewards);

  return {
    loading,
    receipts,
    surveys,
    rewards,
    providers,
    preferences,
    logs,
    summary,
    geminiKeyConfigured,
    companionAvailable,
    refresh,
    updatePreferences,
  };
}
