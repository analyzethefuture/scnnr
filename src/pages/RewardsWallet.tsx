import React, { useState } from 'react';
import { Bell, CheckCircle2, ClipboardCopy, Gift } from 'lucide-react';
import type { RewardRecord, RewardStatus } from '../types/receipt';
import { getRewardStatusLabel, markRewardRedeemed } from '../services/rewardService';
import { requestExpirationNotification } from '../services/platformAdapter';
import { StatusText } from '../components/common/StatusText';

interface RewardsWalletProps {
  rewards: RewardRecord[];
  onRefresh: () => Promise<void>;
  onNavigateSurveys: () => void;
}

export const RewardsWallet: React.FC<RewardsWalletProps> = ({
  rewards,
  onRefresh,
  onNavigateSurveys,
}) => {
  const [filter, setFilter] = useState<'all' | 'issued' | 'advertised' | 'redeemed'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [reminderNotice, setReminderNotice] = useState<string | null>(null);

  const filtered = rewards.filter((r) => {
    if (filter === 'all') return true;
    if (filter === 'issued') return r.status === 'issued' || r.status === 'completion_confirmed';
    return r.status === filter;
  });

  const handleRedeem = async (id: string) => {
    setErrorMsg(null);
    try {
      await markRewardRedeemed(id);
      await onRefresh();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to mark reward redeemed.');
    }
  };

  const handleSendExpirationReminder = async () => {
    const upcoming = rewards.filter(
      (r) => r.expirationDate && r.status !== 'redeemed' && r.status !== 'expired'
    );
    if (upcoming.length === 0) {
      setReminderNotice('No active rewards with upcoming expiration dates.');
      return;
    }
    const next = upcoming[0];
    const ok = await requestExpirationNotification(
      `Reward Expiring: ${next.providerName}`,
      `${next.description} expires on ${next.expirationDate}.`
    );
    setReminderNotice(
      ok
        ? `Local notification scheduled for ${next.providerName} (exp ${next.expirationDate}).`
        : `Reminder: ${next.providerName} (${next.description}) expires ${next.expirationDate}.`
    );
  };

  const statusTone = (status: RewardStatus) => {
    switch (status) {
      case 'issued':
      case 'completion_confirmed':
        return 'success' as const;
      case 'advertised':
        return 'warning' as const;
      case 'redeemed':
        return 'neutral' as const;
      case 'expired':
        return 'danger' as const;
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          {(
            [
              ['all', `All (${rewards.length})`],
              [
                'issued',
                `Ready to Redeem (${rewards.filter((r) => r.status === 'issued' || r.status === 'completion_confirmed').length})`,
              ],
              ['advertised', `Advertised Only (${rewards.filter((r) => r.status === 'advertised').length})`],
              ['redeemed', `Redeemed (${rewards.filter((r) => r.status === 'redeemed').length})`],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`rounded-md px-3 py-1.5 text-xs font-medium whitespace-nowrap ${
                filter === key
                  ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                  : 'text-slate-600 dark:text-slate-300'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void handleSendExpirationReminder()}
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
        >
          <Bell className="h-3.5 w-3.5" />
          Check Expiration Reminders
        </button>
      </div>

      {reminderNotice && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
          {reminderNotice}
        </div>
      )}

      {errorMsg && (
        <div
          role="alert"
          className="rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
        >
          {errorMsg}
        </div>
      )}

      {filtered.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <Gift className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            No rewards in this category
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Advertised incentives appear when receipts carry survey offers. Confirmed rewards are
            recorded only after verified survey completion.
          </p>
          <button
            type="button"
            onClick={onNavigateSurveys}
            className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Go to Survey Center
          </button>
        </section>
      ) : (
        <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
          {filtered.map((rw) => (
            <article
              key={rw.id}
              className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      {rw.providerName}
                    </h3>
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {rw.category.replace(/_/g, ' ')}
                      {rw.advertisedValue !== null ? ` · Est. $${rw.advertisedValue.toFixed(2)}` : ''}
                      {rw.expirationDate ? ` · Expires ${rw.expirationDate}` : ''}
                    </p>
                  </div>
                  <StatusText tone={statusTone(rw.status)} label={getRewardStatusLabel(rw.status)} />
                </div>

                <p className="text-sm text-slate-800 dark:text-slate-200">{rw.description}</p>

                {rw.rewardCode && (
                  <div className="flex items-center justify-between rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-950">
                    <div>
                      <span className="block text-[11px] text-slate-500 dark:text-slate-400">
                        Confirmed Reward / Validation Code
                      </span>
                      <span className="font-mono text-sm font-semibold text-teal-700 dark:text-teal-400">
                        {rw.rewardCode}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        void navigator.clipboard?.writeText(rw.rewardCode!);
                        setCopiedId(rw.id);
                        setTimeout(() => setCopiedId(null), 2000);
                      }}
                      className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200"
                    >
                      <ClipboardCopy className="h-3 w-3" />
                      {copiedId === rw.id ? 'Copied' : 'Copy'}
                    </button>
                  </div>
                )}

                {rw.redemptionInstructions && (
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    {rw.redemptionInstructions}
                  </p>
                )}
              </div>

              <div className="mt-4 flex items-center justify-between border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
                <span className="text-slate-500 dark:text-slate-400">
                  {rw.earnedDate ? `Earned ${rw.earnedDate}` : 'Not yet earned'}
                </span>

                {(rw.status === 'issued' || rw.status === 'completion_confirmed') && (
                  <button
                    type="button"
                    onClick={() => void handleRedeem(rw.id)}
                    className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-xs font-semibold text-white hover:bg-teal-800"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    Mark Redeemed
                  </button>
                )}

                {rw.status === 'advertised' && (
                  <button
                    type="button"
                    onClick={onNavigateSurveys}
                    className="text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400"
                  >
                    Complete Survey to Unlock
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}
    </div>
  );
};
