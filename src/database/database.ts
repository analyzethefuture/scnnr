import type {
  ActivityLogEntry,
  PrivacyPreferences,
  ProviderRegistryEntry,
  ReceiptRecord,
  RewardRecord,
  SurveyInvitation,
} from '../types/receipt';
import {
  cacheVaultSnapshot,
  idbClearAll,
  idbDelete,
  idbGet,
  idbGetAll,
  idbPut,
  type StoredImageRecord,
} from './indexedDb';
import {
  clearLocalEncryptionKey,
  decryptText,
  encryptText,
  type EncryptedPayload,
} from '../services/encryptionService';
import { DEFAULT_PROVIDER_REGISTRY } from '../automation/providerRegistry';

export const DEFAULT_PREFERENCES: PrivacyPreferences = {
  geminiEnabled: true,
  localOcrOnly: false,
  browserAutomationEnabled: true,
  requireExplicitSubmissionApproval: true,
  requestDelayMs: 800,
  darkMode: false,
  defaultCurrency: 'USD',
  encryptLocalImages: true,
};

export interface VaultBackupBundle {
  schemaVersion: number;
  exportedAt: string;
  receipts: ReceiptRecord[];
  surveys: SurveyInvitation[];
  rewards: RewardRecord[];
  providers: ProviderRegistryEntry[];
  preferences: PrivacyPreferences;
}

async function apiJson<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    const body = await res.json().catch(() => ({}));
    const msg = body?.error?.message || `Request failed (${res.status})`;
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function saveEncryptedReceiptImage(
  imageId: string,
  dataUrl: string,
  encrypt: boolean
): Promise<void> {
  const mimeMatch = dataUrl.match(/^data:([^;]+);/);
  const mimeType = mimeMatch ? mimeMatch[1] : 'image/png';
  let record: StoredImageRecord;

  if (encrypt && typeof crypto !== 'undefined' && crypto.subtle) {
    const payload = await encryptText(dataUrl);
    record = {
      id: imageId,
      encrypted: true,
      payload,
      mimeType,
      createdAt: new Date().toISOString(),
    };
  } else {
    record = {
      id: imageId,
      encrypted: false,
      payload: dataUrl,
      mimeType,
      createdAt: new Date().toISOString(),
    };
  }
  await idbPut('images', record);
}

export async function loadEncryptedReceiptImage(imageId: string): Promise<string | null> {
  const record = await idbGet<StoredImageRecord>('images', imageId);
  if (!record) return null;
  if (!record.encrypted) {
    return typeof record.payload === 'string' ? record.payload : null;
  }
  try {
    return await decryptText(record.payload as EncryptedPayload);
  } catch {
    return null;
  }
}

export const localVaultDb = {
  async listReceipts(): Promise<ReceiptRecord[]> {
    try {
      const data = await apiJson<{ receipts: ReceiptRecord[] }>('/api/receipts');
      await cacheVaultSnapshot({ receipts: data.receipts });
      return data.receipts;
    } catch {
      const cached = await idbGetAll<ReceiptRecord>('receipts');
      return cached.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    }
  },

  async saveReceipt(receipt: ReceiptRecord): Promise<ReceiptRecord> {
    await idbPut('receipts', receipt);
    if (receipt.survey) {
      await idbPut('surveys', receipt.survey);
    }
    try {
      const res = await apiJson<{ receipt: ReceiptRecord }>('/api/receipts', {
        method: 'POST',
        body: JSON.stringify(receipt),
      });
      return res.receipt;
    } catch {
      return receipt;
    }
  },

  async updateReceipt(receipt: ReceiptRecord): Promise<ReceiptRecord> {
    await idbPut('receipts', receipt);
    try {
      const res = await apiJson<{ receipt: ReceiptRecord }>(`/api/receipts/${receipt.id}`, {
        method: 'PUT',
        body: JSON.stringify(receipt),
      });
      return res.receipt;
    } catch {
      return receipt;
    }
  },

  async deleteReceipt(id: string, encryptedImageId?: string | null): Promise<void> {
    await idbDelete('receipts', id);
    if (encryptedImageId) {
      await idbDelete('images', encryptedImageId).catch(() => {});
    }
    try {
      await apiJson(`/api/receipts/${id}`, { method: 'DELETE' });
    } catch {
      // Offline deletion persisted in IndexedDB
    }
  },

  async listSurveys(): Promise<SurveyInvitation[]> {
    try {
      const data = await apiJson<{ surveys: SurveyInvitation[] }>('/api/surveys');
      await cacheVaultSnapshot({ surveys: data.surveys });
      return data.surveys;
    } catch {
      return idbGetAll<SurveyInvitation>('surveys');
    }
  },

  async listRewards(): Promise<RewardRecord[]> {
    try {
      const data = await apiJson<{ rewards: RewardRecord[] }>('/api/rewards');
      await cacheVaultSnapshot({ rewards: data.rewards });
      return data.rewards;
    } catch {
      return idbGetAll<RewardRecord>('rewards');
    }
  },

  async saveReward(reward: RewardRecord): Promise<RewardRecord> {
    await idbPut('rewards', reward);
    try {
      const data = await apiJson<{ reward: RewardRecord }>('/api/rewards', {
        method: 'POST',
        body: JSON.stringify(reward),
      });
      return data.reward;
    } catch {
      return reward;
    }
  },

  async redeemReward(id: string): Promise<RewardRecord> {
    const data = await apiJson<{ reward: RewardRecord }>(`/api/rewards/${id}/redeem`, {
      method: 'POST',
    });
    await idbPut('rewards', data.reward);
    return data.reward;
  },

  async getProviders(): Promise<ProviderRegistryEntry[]> {
    try {
      const data = await apiJson<{ providers: ProviderRegistryEntry[] }>('/api/surveys/providers');
      await cacheVaultSnapshot({ providers: data.providers });
      return data.providers;
    } catch {
      const cached = await idbGetAll<ProviderRegistryEntry>('providers');
      return cached.length > 0 ? cached : DEFAULT_PROVIDER_REGISTRY;
    }
  },

  async saveCustomProvider(provider: ProviderRegistryEntry): Promise<ProviderRegistryEntry> {
    await idbPut('providers', provider);
    try {
      const data = await apiJson<{ provider: ProviderRegistryEntry }>('/api/surveys/providers', {
        method: 'POST',
        body: JSON.stringify(provider),
      });
      return data.provider;
    } catch {
      return provider;
    }
  },

  async getPreferences(): Promise<PrivacyPreferences> {
    try {
      const data = await apiJson<{ preferences: PrivacyPreferences }>('/api/vault/preferences');
      await cacheVaultSnapshot({ preferences: data.preferences });
      return { ...DEFAULT_PREFERENCES, ...data.preferences };
    } catch {
      const cached = await idbGet<{ key: string; value: PrivacyPreferences }>(
        'preferences',
        'privacy'
      );
      return { ...DEFAULT_PREFERENCES, ...(cached?.value || {}) };
    }
  },

  async savePreferences(prefs: PrivacyPreferences): Promise<PrivacyPreferences> {
    await idbPut('preferences', { key: 'privacy', value: prefs });
    try {
      const data = await apiJson<{ preferences: PrivacyPreferences }>('/api/vault/preferences', {
        method: 'PUT',
        body: JSON.stringify(prefs),
      });
      return data.preferences;
    } catch {
      return prefs;
    }
  },

  async listActivityLogs(): Promise<ActivityLogEntry[]> {
    try {
      const data = await apiJson<{ logs: ActivityLogEntry[] }>('/api/vault/logs');
      return data.logs;
    } catch {
      const cached = await idbGetAll<ActivityLogEntry>('activity_logs');
      return cached.sort((a, b) => b.timestamp.localeCompare(a.timestamp));
    }
  },

  async exportVault(): Promise<VaultBackupBundle> {
    try {
      return await apiJson<VaultBackupBundle>('/api/vault/export');
    } catch {
      const [receipts, surveys, rewards, providers, preferences] = await Promise.all([
        this.listReceipts(),
        this.listSurveys(),
        this.listRewards(),
        this.getProviders(),
        this.getPreferences(),
      ]);
      return {
        schemaVersion: 1,
        exportedAt: new Date().toISOString(),
        receipts,
        surveys,
        rewards,
        providers,
        preferences,
      };
    }
  },

  async restoreVault(bundle: VaultBackupBundle): Promise<void> {
    await apiJson('/api/vault/restore', {
      method: 'POST',
      body: JSON.stringify(bundle),
    });
    await idbClearAll();
    await cacheVaultSnapshot({
      receipts: bundle.receipts,
      surveys: bundle.surveys,
      rewards: bundle.rewards,
      providers: bundle.providers,
      preferences: bundle.preferences,
    });
  },

  async purgeAllLocalData(): Promise<void> {
    await idbClearAll();
    clearLocalEncryptionKey();
    try {
      await apiJson('/api/vault/purge', { method: 'DELETE' });
    } catch {
      // Offline purge still cleared IndexedDB & keys
    }
  },
};
