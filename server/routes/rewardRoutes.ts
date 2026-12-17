import { Router } from 'express';
import type { RewardRecord } from '../../src/types/receipt.ts';
import { listRewardsDb, logActivity, saveRewardDb } from '../db/sqliteDb.ts';

export const rewardRoutes = Router();

rewardRoutes.get('/', (_req, res) => {
  res.json({ rewards: listRewardsDb() });
});

rewardRoutes.post('/', (req, res) => {
  try {
    const body = req.body as RewardRecord;
    if (!body || !body.id || !body.description) {
      res.status(400).json({
        error: {
          code: 'INVALID_REWARD',
          message: 'Reward ID and description are required.',
          recoverySteps: ['Provide valid reward details.'],
        },
      });
      return;
    }
    const saved = saveRewardDb(body);
    res.status(201).json({ reward: saved });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'REWARD_SAVE_FAILED',
        message: err instanceof Error ? err.message : 'Failed to save reward.',
        recoverySteps: ['Retry saving reward.'],
      },
    });
  }
});

rewardRoutes.post('/:id/redeem', (req, res) => {
  const rewards = listRewardsDb();
  const target = rewards.find((r) => r.id === req.params.id);
  if (!target) {
    res.status(404).json({
      error: {
        code: 'REWARD_NOT_FOUND',
        message: 'Reward record not found.',
        recoverySteps: ['Refresh Rewards Wallet.'],
      },
    });
    return;
  }
  if (target.status === 'advertised') {
    res.status(400).json({
      error: {
        code: 'UNVERIFIED_REWARD',
        message: 'Cannot redeem an advertised incentive before survey completion is confirmed.',
        recoverySteps: ['Complete and verify the receipt survey first.'],
      },
    });
    return;
  }

  const updated: RewardRecord = {
    ...target,
    status: 'redeemed',
    redeemedAt: new Date().toISOString(),
  };
  saveRewardDb(updated);
  logActivity('reward', 'Reward marked redeemed', `${updated.providerName} · ${updated.description}`, 'ok');
  res.json({ reward: updated });
});
