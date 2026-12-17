import { localVaultDb } from '../database/database';
import type { RewardRecord } from '../types/receipt';

export async function loadRewards(): Promise<RewardRecord[]> {
  return localVaultDb.listRewards();
}

export async function markRewardRedeemed(id: string): Promise<RewardRecord> {
  return localVaultDb.redeemReward(id);
}

export function getRewardStatusLabel(status: RewardRecord['status']): string {
  switch (status) {
    case 'advertised':
      return 'Advertised Incentive';
    case 'completion_confirmed':
      return 'Survey Confirmed';
    case 'issued':
      return 'Reward Issued';
    case 'redeemed':
      return 'Redeemed';
    case 'expired':
      return 'Expired';
  }
}
