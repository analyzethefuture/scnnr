import React from 'react';
import {
  ArrowRight,
  Gift,
  ReceiptText,
  ScanLine,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type {
  AnalyticsSummary,
  ReceiptRecord,
  RewardRecord,
  SurveyInvitation,
} from '../types/receipt';
import type { NavRoute } from '../components/common/SidebarNav';
import { StatusText } from '../components/common/StatusText';
import { getRewardStatusLabel } from '../services/rewardService';

interface DashboardProps {
  loading: boolean;
  receipts: ReceiptRecord[];
  surveys: SurveyInvitation[];
  rewards: RewardRecord[];
  summary: AnalyticsSummary;
  defaultCurrency: string;
  onNavigate: (route: NavRoute) => void;
  onSelectReceipt: (receiptId: string) => void;
  onOpenSurvey: (surveyId: string) => void;
}

export const Dashboard: React.FC<DashboardProps> = ({
  loading,
  receipts,
  surveys,
  rewards,
  summary,
  defaultCurrency,
  onNavigate,
  onSelectReceipt,
  onOpenSurvey,
}) => {
  const availableSurveys = surveys.filter(
    (s) => s.status !== 'submitted_verified' && s.status !== 'expired'
  );
  const recentEarned = rewards.filter(
    (r) => r.status === 'issued' || r.status === 'completion_confirmed' || r.status === 'redeemed'
  );

  const kpis = [
    { label: 'Receipts Scanned', value: String(summary.totalReceipts), sub: 'Stored locally' },
    { label: 'Surveys Available', value: String(summary.surveysAvailable), sub: 'Ready for review' },
    { label: 'Surveys Completed', value: String(summary.surveysCompleted), sub: 'Verified submissions' },
    { label: 'Rewards Earned', value: String(summary.rewardsEarnedCount), sub: 'Confirmed or issued' },
    {
      label: 'Awaiting Redemption',
      value: String(summary.rewardsAwaitingRedemption),
      sub: 'Unused codes',
    },
    {
      label: 'Total Expenditure',
      value: `${defaultCurrency} $${summary.totalSpent.toFixed(2)}`,
      sub: `Tax $${summary.totalTax.toFixed(2)}`,
    },
  ];

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div
              key={i}
              className="h-24 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
            />
          ))}
        </div>
        <div className="h-72 animate-pulse rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900" />
      </div>
    );
  }

  return (
    <div className="space-y-8">
      {/* KPI Row */}
      <section aria-label="Vault overview metrics">
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-6">
          {kpis.map((kpi) => (
            <div
              key={kpi.label}
              className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900"
            >
              <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{kpi.label}</p>
              <p className="mt-2 font-mono text-xl font-semibold tracking-tight text-slate-900 tabular-nums dark:text-slate-100">
                {kpi.value}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{kpi.sub}</p>
            </div>
          ))}
        </div>
      </section>

      {receipts.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-8 md:p-10 dark:border-slate-800 dark:bg-slate-900">
          <div className="max-w-xl space-y-4">
            <h2 className="font-display text-2xl font-semibold text-slate-900 dark:text-slate-100">
              Your local receipt vault is ready
            </h2>
            <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
              Scan a paper receipt, upload a JPG, PNG, HEIC, or PDF document, or load a test receipt
              fixture to run local OCR, QR survey discovery, rewards tracking, and purchase
              intelligence without uploading your data to any cloud account.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={() => onNavigate('scanner')}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800"
              >
                <ScanLine className="h-4 w-4" />
                Scan or Upload First Receipt
              </button>
              <button
                type="button"
                onClick={() => onNavigate('settings')}
                className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                Review Privacy Controls
              </button>
            </div>
          </div>
        </section>
      ) : (
        <>
          {/* Main Chart + Expiring Incentives */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
                <div>
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Observed Daily Expenditure
                  </h2>
                  <p className="text-xs text-slate-500 dark:text-slate-400">
                    Computed from {summary.totalReceipts} locally stored receipt(s)
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => onNavigate('insights')}
                  className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400 whitespace-nowrap"
                >
                  Full analytics
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>

              <div className="mt-4 h-64 w-full" data-testid="dashboard-spend-chart">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={summary.dailySpend} margin={{ top: 8, right: 12, left: 0, bottom: 0 }}>
                    <defs>
                      <linearGradient id="tealSpendFill" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#0f766e" stopOpacity={0.22} />
                        <stop offset="95%" stopColor="#0f766e" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                    <XAxis
                      dataKey="date"
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fontSize: 11, fill: '#64748b' }}
                      axisLine={false}
                      tickLine={false}
                      tickFormatter={(v) => `$${v}`}
                    />
                    <Tooltip
                      formatter={(val) => [`$${Number(val).toFixed(2)}`, 'Spent']}
                      contentStyle={{
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '12px',
                      }}
                    />
                    <Area
                      type="monotone"
                      dataKey="amount"
                      stroke="#0f766e"
                      strokeWidth={2}
                      fill="url(#tealSpendFill)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </section>

            {/* Top Merchants & Expiring Reminders */}
            <section className="flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div>
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Top Merchants
                </h2>
                <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
                  {summary.spendingByMerchant.slice(0, 4).map((m) => (
                    <div key={m.merchant} className="flex items-center justify-between py-2.5 text-sm">
                      <div className="min-w-0 pr-3">
                        <p className="font-medium text-slate-900 truncate dark:text-slate-100">
                          {m.merchant}
                        </p>
                        <p className="text-xs text-slate-500 dark:text-slate-400">
                          {m.visits} {m.visits === 1 ? 'visit' : 'visits'} · Avg $
                          {m.averageBasket.toFixed(2)}
                        </p>
                      </div>
                      <span className="font-mono text-sm font-medium text-slate-900 tabular-nums dark:text-slate-100">
                        ${m.total.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              <div className="mt-6 border-t border-slate-100 pt-4 dark:border-slate-800">
                <h3 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Upcoming Expirations (14 Days)
                </h3>
                {summary.expiringRewards.length === 0 ? (
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    No active incentives expiring within 14 days.
                  </p>
                ) : (
                  <ul className="mt-2 space-y-2">
                    {summary.expiringRewards.slice(0, 3).map((rw) => (
                      <li
                        key={rw.id}
                        className="flex items-center justify-between text-xs text-slate-700 dark:text-slate-300"
                      >
                        <span className="truncate pr-2">{rw.providerName}</span>
                        <span className="font-mono text-amber-700 tabular-nums dark:text-amber-400 whitespace-nowrap">
                          Exp {rw.expirationDate}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </section>
          </div>

          {/* 3-Column Bottom Grid: Recent Receipts, Available Surveys, Recent Rewards */}
          <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
            {/* Recent Receipts */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Recent Receipts
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('receipts')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400"
                >
                  View all
                </button>
              </div>
              <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                {receipts.slice(0, 5).map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => onSelectReceipt(r.id)}
                    className="flex w-full items-center justify-between py-3 text-left hover:bg-slate-50 dark:hover:bg-slate-800/50 rounded-md px-1 transition-colors"
                  >
                    <div className="min-w-0 pr-3">
                      <p className="text-sm font-medium text-slate-900 truncate dark:text-slate-100">
                        {r.merchant.name || 'Unnamed Merchant'}
                      </p>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {r.merchant.category} · {r.transaction.date || r.createdAt.slice(0, 10)} ·{' '}
                        {r.items.length} items
                      </p>
                    </div>
                    <span className="font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      ${r.financials.total.toFixed(2)}
                    </span>
                  </button>
                ))}
              </div>
            </section>

            {/* Available Survey Invitations */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Available Surveys
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('surveys')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400"
                >
                  Open center
                </button>
              </div>
              {availableSurveys.length === 0 ? (
                <div className="py-8 text-center">
                  <ReceiptText className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    No open survey invitations right now.
                  </p>
                </div>
              ) : (
                <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {availableSurveys.slice(0, 5).map((s) => (
                    <div key={s.id} className="flex items-center justify-between py-3 gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate dark:text-slate-100">
                          {s.merchantName}
                        </p>
                        <p className="text-xs text-slate-500 truncate dark:text-slate-400">
                          {s.advertisedIncentive || s.destinationDomain || 'Survey invitation'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => onOpenSurvey(s.id)}
                        className="rounded-md border border-slate-200 px-2.5 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap shrink-0 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                      >
                        Prepare
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Recently Earned Rewards */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
              <div className="flex items-center justify-between pb-3 border-b border-slate-100 dark:border-slate-800">
                <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                  Recently Earned Rewards
                </h2>
                <button
                  type="button"
                  onClick={() => onNavigate('rewards')}
                  className="text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400"
                >
                  Wallet
                </button>
              </div>
              {recentEarned.length === 0 ? (
                <div className="py-8 text-center">
                  <Gift className="mx-auto h-6 w-6 text-slate-300 dark:text-slate-600" />
                  <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                    Complete and verify a survey to record confirmed rewards here.
                  </p>
                </div>
              ) : (
                <div className="mt-2 divide-y divide-slate-100 dark:divide-slate-800">
                  {recentEarned.slice(0, 5).map((rw) => (
                    <div key={rw.id} className="py-3 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-slate-900 truncate dark:text-slate-100">
                          {rw.providerName}
                        </p>
                        <StatusText
                          tone={rw.status === 'redeemed' ? 'neutral' : 'success'}
                          label={getRewardStatusLabel(rw.status)}
                        />
                      </div>
                      <p className="text-xs text-slate-600 truncate dark:text-slate-300">
                        {rw.description}
                      </p>
                      {rw.rewardCode && (
                        <p className="font-mono text-xs text-teal-700 dark:text-teal-400">
                          Code: {rw.rewardCode}
                        </p>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </section>
          </div>
        </>
      )}
    </div>
  );
};
