import React, { useState } from 'react';
import { BarChart3, Loader2, Sparkles } from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import type { AnalyticsSummary, PrivacyPreferences } from '../types/receipt';
import { requestAiInsights } from '../services/geminiService';

interface SpendingInsightsProps {
  summary: AnalyticsSummary;
  preferences: PrivacyPreferences;
  geminiKeyConfigured: boolean;
  onNavigateScan: () => void;
}

export const SpendingInsights: React.FC<SpendingInsightsProps> = ({
  summary,
  preferences,
  geminiKeyConfigured,
  onNavigateScan,
}) => {
  const [period, setPeriod] = useState<'daily' | 'weekly' | 'monthly' | 'yearly'>('daily');
  const [aiLoading, setAiLoading] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiResult, setAiResult] = useState<{
    insights: {
      headline: string;
      observedPatterns: string[];
      savingsOpportunities: string[];
      dataSufficiencyWarning?: string;
    };
    opportunities: {
      opportunities: Array<{ title: string; action: string; urgency: string }>;
    };
  } | null>(null);

  const timeSeries =
    period === 'daily'
      ? summary.dailySpend.map((d) => ({ label: d.date, amount: d.amount }))
      : period === 'weekly'
        ? summary.weeklySpend.map((w) => ({ label: w.week, amount: w.amount }))
        : period === 'monthly'
          ? summary.monthlySpend.map((m) => ({ label: m.month, amount: m.amount }))
          : summary.yearlySpend.map((y) => ({ label: y.year, amount: y.amount }));

  const handleGenerateAiInsights = async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const res = await requestAiInsights();
      setAiResult(res);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to generate AI insights.');
    } finally {
      setAiLoading(false);
    }
  };

  if (summary.totalReceipts === 0) {
    return (
      <section className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
        <BarChart3 className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
        <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
          No purchase data analyzed yet
        </h2>
        <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
          Scan at least two receipts to unlock product price history, merchant comparisons, and
          duplicate purchase detection.
        </p>
        <button
          type="button"
          onClick={onNavigateScan}
          className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
        >
          Scan Receipt
        </button>
      </section>
    );
  }

  return (
    <div className="space-y-6">
      {/* Observed vs Estimate Notice + AI Trigger */}
      <section className="flex flex-col gap-4 rounded-xl border border-slate-200 bg-white p-5 sm:flex-row sm:items-center sm:justify-between dark:border-slate-800 dark:bg-slate-900">
        <div className="space-y-1">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            Observed Purchase Intelligence
          </h2>
          <p className="text-xs text-slate-600 dark:text-slate-300">
            {summary.observedVsEstimatedNote}
          </p>
        </div>
        {preferences.geminiEnabled && !preferences.localOcrOnly && geminiKeyConfigured && (
          <button
            type="button"
            disabled={aiLoading || summary.insufficientDataForInsights}
            onClick={() => void handleGenerateAiInsights()}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50 whitespace-nowrap shrink-0"
          >
            {aiLoading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Sparkles className="h-3.5 w-3.5" />}
            Generate AI Insights
          </button>
        )}
      </section>

      {aiError && (
        <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
          {aiError}
        </div>
      )}

      {aiResult && (
        <section className="rounded-xl border border-teal-200 bg-teal-50/50 p-5 space-y-3 dark:border-teal-900 dark:bg-teal-950/20">
          <h3 className="font-display text-sm font-semibold text-teal-950 dark:text-teal-200">
            {aiResult.insights.headline}
          </h3>
          <div className="grid grid-cols-1 gap-4 md:grid-cols-2 text-xs">
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-300">Observed Patterns</p>
              <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
                {aiResult.insights.observedPatterns.map((p, i) => (
                  <li key={i}>· {p}</li>
                ))}
              </ul>
            </div>
            <div>
              <p className="font-semibold text-slate-700 dark:text-slate-300">
                Estimated Savings Opportunities
              </p>
              <ul className="mt-1.5 space-y-1 text-slate-600 dark:text-slate-300">
                {aiResult.insights.savingsOpportunities.map((s, i) => (
                  <li key={i}>· {s}</li>
                ))}
              </ul>
            </div>
          </div>
        </section>
      )}

      {/* KPI Strip */}
      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg Transaction Value</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            ${summary.averageTransactionValue.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Avg Basket Size</p>
          <p className="mt-1 font-mono text-lg font-semibold text-slate-900 tabular-nums dark:text-slate-100">
            {summary.averageBasketSize} items
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Discounts Observed</p>
          <p className="mt-1 font-mono text-lg font-semibold text-emerald-700 tabular-nums dark:text-emerald-400">
            ${summary.totalDiscounts.toFixed(2)}
          </p>
        </div>
        <div className="rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900">
          <p className="text-xs text-slate-500 dark:text-slate-400">Confirmed Reward Value</p>
          <p className="mt-1 font-mono text-lg font-semibold text-teal-700 tabular-nums dark:text-teal-400">
            ${summary.confirmedRewardValue.toFixed(2)}
          </p>
        </div>
      </div>

      {/* Spending Over Time + Category Breakdown */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Expenditure Timeline
            </h3>
            <div className="inline-flex rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
              {(['daily', 'weekly', 'monthly', 'yearly'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setPeriod(p)}
                  className={`rounded px-2.5 py-1 text-xs font-medium capitalize ${
                    period === p
                      ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                      : 'text-slate-600 dark:text-slate-300'
                  }`}
                >
                  {p}
                </button>
              ))}
            </div>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={timeSeries}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" vertical={false} />
                <XAxis dataKey="label" tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} />
                <YAxis tick={{ fontSize: 11, fill: '#64748b' }} axisLine={false} tickFormatter={(v) => `$${v}`} />
                <Tooltip formatter={(v) => [`$${Number(v).toFixed(2)}`, 'Spent']} />
                <Bar dataKey="amount" fill="#0f766e" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <div className="pb-4 border-b border-slate-100 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Spending by Category
            </h3>
          </div>
          <div className="mt-4 h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={summary.spendingByCategory} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                <XAxis type="number" tick={{ fontSize: 11, fill: '#64748b' }} tickFormatter={(v) => `$${v}`} />
                <YAxis
                  type="category"
                  dataKey="category"
                  width={100}
                  tick={{ fontSize: 11, fill: '#64748b' }}
                />
                <Tooltip formatter={(v) => [`$${Number(v).toFixed(2)}`, 'Category Total']} />
                <Bar dataKey="total" fill="#334155" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </section>
      </div>

      {/* Product Intelligence Table & Merchant Price Comparisons */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
            Top Purchased Products
          </h3>
          <div className="mt-3 overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="py-2 font-medium">Product</th>
                  <th className="py-2 text-right font-medium">Qty</th>
                  <th className="py-2 text-right font-medium">Avg Price</th>
                  <th className="py-2 text-right font-medium">Total</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {summary.topProducts.slice(0, 8).map((p) => (
                  <tr key={p.name}>
                    <td className="py-2.5 pr-2 font-medium text-slate-900 dark:text-slate-100">
                      {p.name}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">{p.totalQuantity}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      ${p.averagePrice.toFixed(2)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-medium tabular-nums">
                      ${p.totalSpent.toFixed(2)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>

        <section className="rounded-xl border border-slate-200 bg-white p-6 space-y-5 dark:border-slate-800 dark:bg-slate-900">
          <div>
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Cross-Merchant Price Comparisons
            </h3>
            {summary.merchantPriceComparisons.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                Appears automatically when the same item is observed across 2 or more merchants.
              </p>
            ) : (
              <div className="mt-3 space-y-3">
                {summary.merchantPriceComparisons.map((cmp) => (
                  <div
                    key={cmp.productName}
                    className="rounded-lg border border-slate-200 p-3 text-xs dark:border-slate-800"
                  >
                    <div className="flex items-center justify-between font-medium">
                      <span className="text-slate-900 dark:text-slate-100">{cmp.productName}</span>
                      <span className="font-mono text-teal-700 dark:text-teal-400">
                        Spread ${cmp.spread.toFixed(2)}
                      </span>
                    </div>
                    <div className="mt-1.5 flex flex-wrap gap-3 text-slate-600 dark:text-slate-300">
                      {cmp.offers.map((o) => (
                        <span key={o.merchant}>
                          {o.merchant}: <strong className="font-mono">${o.averagePrice.toFixed(2)}</strong>
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="border-t border-slate-100 pt-4 dark:border-slate-800">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Repeat &amp; Duplicate Item Detections
            </h3>
            {summary.duplicatePurchases.length === 0 ? (
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                No repeated product purchases observed across receipts yet.
              </p>
            ) : (
              <ul className="mt-2 space-y-1.5 text-xs text-slate-600 dark:text-slate-300">
                {summary.duplicatePurchases.slice(0, 5).map((d) => (
                  <li key={d.productName} className="flex items-center justify-between">
                    <span>{d.productName}</span>
                    <span className="font-mono tabular-nums">
                      {d.occurrences}× ({d.dates[0]} .. {d.dates[d.dates.length - 1]})
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
