import React, { useState } from 'react';
import { Download, Printer, Share2 } from 'lucide-react';
import type { AnalyticsSummary, ReceiptRecord, RewardRecord } from '../types/receipt';
import { shareSummaryText } from '../services/platformAdapter';

interface ReportsProps {
  receipts: ReceiptRecord[];
  rewards: RewardRecord[];
  summary: AnalyticsSummary;
}

export const Reports: React.FC<ReportsProps> = ({ receipts, rewards, summary }) => {
  const [shareMsg, setShareMsg] = useState<string | null>(null);

  const handleDownloadCsv = () => {
    const header = [
      'Receipt ID',
      'Date',
      'Merchant',
      'Category',
      'Receipt #',
      'Subtotal',
      'Tax',
      'Tip',
      'Discount',
      'Total',
      'Currency',
      'Survey Status',
    ];
    const rows = receipts.map((r) => [
      r.id,
      r.transaction.date,
      `"${(r.merchant.name || '').replace(/"/g, '""')}"`,
      `"${(r.merchant.category || '').replace(/"/g, '""')}"`,
      r.transaction.receiptNumber,
      r.financials.subtotal.toFixed(2),
      r.financials.tax.toFixed(2),
      r.financials.tip.toFixed(2),
      r.financials.discount.toFixed(2),
      r.financials.total.toFixed(2),
      r.financials.currency,
      r.survey?.status || 'none',
    ]);
    const csv = [header.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `smartreceipt-ledger-${new Date().toISOString().slice(0, 10)}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleShareSummary = async () => {
    const text = `SmartReceipt AI Summary: ${summary.totalReceipts} receipts · Total $${summary.totalSpent.toFixed(2)} (Tax $${summary.totalTax.toFixed(2)}) · ${summary.surveysCompleted} verified surveys · ${summary.rewardsEarnedCount} confirmed rewards.`;
    const shared = await shareSummaryText('SmartReceipt AI Expense Report', text);
    setShareMsg(
      shared ? 'Expense summary shared or copied to clipboard.' : 'Share unavailable in this browser.'
    );
    setTimeout(() => setShareMsg(null), 3000);
  };

  return (
    <div className="space-y-6">
      <section className="flex flex-wrap items-center justify-between gap-4 rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900 no-print">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
            Financial &amp; Tax Summary Reports
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Export clean CSV ledgers, print structured summaries, or share totals locally.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            onClick={handleDownloadCsv}
            disabled={receipts.length === 0}
            className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
          >
            <Download className="h-4 w-4" />
            Download CSV Ledger
          </button>
          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Printer className="h-4 w-4" />
            Print Report
          </button>
          <button
            type="button"
            onClick={() => void handleShareSummary()}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 px-3.5 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <Share2 className="h-4 w-4" />
            Share Summary
          </button>
        </div>
      </section>

      {shareMsg && (
        <div className="rounded-lg border border-teal-200 bg-teal-50 p-3 text-xs text-teal-900 dark:border-teal-900 dark:bg-teal-950/30 dark:text-teal-200">
          {shareMsg}
        </div>
      )}

      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="grid grid-cols-2 gap-4 border-b border-slate-100 pb-5 md:grid-cols-4 dark:border-slate-800">
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Receipts Reported</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums">{summary.totalReceipts}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Gross Expenditure</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
              ${summary.totalSpent.toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Total Tax Paid</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
              ${summary.totalTax.toFixed(2)}
            </p>
          </div>
          <div>
            <p className="text-xs text-slate-500 dark:text-slate-400">Confirmed Rewards</p>
            <p className="mt-1 font-mono text-lg font-semibold tabular-nums">
              {rewards.filter((r) => r.status !== 'advertised').length}
            </p>
          </div>
        </div>

        <div className="mt-5 overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-slate-200 text-slate-500 dark:border-slate-800 dark:text-slate-400">
              <tr>
                <th className="py-2 font-medium">Date</th>
                <th className="py-2 font-medium">Merchant</th>
                <th className="py-2 font-medium">Category</th>
                <th className="py-2 text-right font-medium">Subtotal</th>
                <th className="py-2 text-right font-medium">Tax</th>
                <th className="py-2 text-right font-medium">Total</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
              {receipts.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-8 text-center text-slate-400">
                    No receipts recorded yet.
                  </td>
                </tr>
              ) : (
                receipts.map((r) => (
                  <tr key={r.id}>
                    <td className="py-2.5 font-mono tabular-nums">{r.transaction.date || 'N/A'}</td>
                    <td className="py-2.5 font-medium text-slate-900 dark:text-slate-100">
                      {r.merchant.name}
                    </td>
                    <td className="py-2.5 text-slate-500 dark:text-slate-400">
                      {r.merchant.category}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      ${r.financials.subtotal.toFixed(2)}
                    </td>
                    <td className="py-2.5 text-right font-mono tabular-nums">
                      ${r.financials.tax.toFixed(2)}
                    </td>
                    <td className="py-2.5 text-right font-mono font-semibold tabular-nums">
                      ${r.financials.total.toFixed(2)}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
