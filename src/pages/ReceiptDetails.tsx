import React, { useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckSquare,
  Eye,
  ReceiptText,
  Search,
  Trash2,
} from 'lucide-react';
import type { ReceiptRecord } from '../types/receipt';
import { loadEncryptedReceiptImage, localVaultDb } from '../database/database';
import { StatusText } from '../components/common/StatusText';

interface ReceiptDetailsProps {
  receipts: ReceiptRecord[];
  selectedReceiptId: string | null;
  onSelectReceipt: (id: string | null) => void;
  onRefresh: () => Promise<void>;
  onOpenSurvey: (surveyId: string) => void;
  onNavigateScan: () => void;
}

export const ReceiptDetails: React.FC<ReceiptDetailsProps> = ({
  receipts,
  selectedReceiptId,
  onSelectReceipt,
  onRefresh,
  onOpenSurvey,
  onNavigateScan,
}) => {
  const [searchQuery, setSearchQuery] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [decryptedImageUrl, setDecryptedImageUrl] = useState<string | null>(null);
  const [showRawOcr, setShowRawOcr] = useState(false);

  const selected = receipts.find((r) => r.id === selectedReceiptId) || null;

  useEffect(() => {
    let cancelled = false;
    if (!selected?.encryptedImageId) {
      setDecryptedImageUrl(null);
      return;
    }
    loadEncryptedReceiptImage(selected.encryptedImageId)
      .then((url) => {
        if (!cancelled) setDecryptedImageUrl(url);
      })
      .catch(() => {
        if (!cancelled) setDecryptedImageUrl(null);
      });
    return () => {
      cancelled = true;
    };
  }, [selected]);

  const categories = ['All', ...Array.from(new Set(receipts.map((r) => r.merchant.category).filter(Boolean)))];

  const filtered = receipts.filter((r) => {
    const matchesCat = categoryFilter === 'All' || r.merchant.category === categoryFilter;
    const q = searchQuery.trim().toLowerCase();
    const matchesQuery =
      !q ||
      r.merchant.name.toLowerCase().includes(q) ||
      r.transaction.receiptNumber.toLowerCase().includes(q) ||
      r.items.some((it) => it.name.toLowerCase().includes(q));
    return matchesCat && matchesQuery;
  });

  const handleDelete = async (r: ReceiptRecord) => {
    await localVaultDb.deleteReceipt(r.id, r.encryptedImageId);
    if (selectedReceiptId === r.id) {
      onSelectReceipt(null);
    }
    await onRefresh();
  };

  if (selected) {
    return (
      <div className="space-y-6">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => onSelectReceipt(null)}
            className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to My Receipts
          </button>

          <div className="flex items-center gap-2">
            {selected.survey && (
              <button
                type="button"
                onClick={() => onOpenSurvey(selected.survey!.id)}
                className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <CheckSquare className="h-4 w-4" />
                Open Survey Session
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleDelete(selected)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-red-200 px-3.5 py-2 text-xs font-medium text-red-700 hover:bg-red-50 dark:border-red-900 dark:text-red-400 dark:hover:bg-red-950/40"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Receipt
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4 dark:border-slate-800">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-slate-100">
                  {selected.merchant.name || 'Unnamed Merchant'}
                </h2>
                <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                  {selected.merchant.category} · {selected.merchant.address || 'Address not printed'} ·{' '}
                  Store #{selected.merchant.storeNumber || 'N/A'}
                </p>
              </div>
              <StatusText
                tone={selected.validationPassed ? 'success' : 'warning'}
                label={selected.validationPassed ? 'Math Verified' : 'Needs Review'}
              />
            </div>

            <div className="mt-4 grid grid-cols-2 gap-4 text-xs sm:grid-cols-4">
              <div>
                <span className="text-slate-500 dark:text-slate-400">Date &amp; Time</span>
                <p className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {selected.transaction.date || 'N/A'} {selected.transaction.time}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Receipt #</span>
                <p className="mt-0.5 font-mono font-medium text-slate-900 dark:text-slate-100">
                  {selected.transaction.receiptNumber || 'N/A'}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Payment</span>
                <p className="mt-0.5 font-medium text-slate-900 dark:text-slate-100">
                  {selected.transaction.paymentMethod || 'Not specified'}
                </p>
              </div>
              <div>
                <span className="text-slate-500 dark:text-slate-400">Total Paid</span>
                <p className="mt-0.5 font-mono text-sm font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                  {selected.financials.currency} ${selected.financials.total.toFixed(2)}
                </p>
              </div>
            </div>

            <div className="mt-6 overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                  <tr>
                    <th className="px-3 py-2 font-medium">Product</th>
                    <th className="px-3 py-2 font-medium">Category</th>
                    <th className="px-3 py-2 text-right font-medium">Qty</th>
                    <th className="px-3 py-2 text-right font-medium">Unit</th>
                    <th className="px-3 py-2 text-right font-medium">Total</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                  {selected.items.map((item) => (
                    <tr key={item.id}>
                      <td className="px-3 py-2 font-medium text-slate-900 dark:text-slate-100">
                        {item.name}
                      </td>
                      <td className="px-3 py-2 text-slate-500 dark:text-slate-400">
                        {item.category}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        {item.quantity}
                      </td>
                      <td className="px-3 py-2 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                        ${item.unitPrice.toFixed(2)}
                      </td>
                      <td className="px-3 py-2 text-right font-mono font-medium tabular-nums text-slate-900 dark:text-slate-100">
                        ${item.lineTotal.toFixed(2)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="mt-4 flex flex-wrap justify-end gap-6 border-t border-slate-100 pt-4 text-xs dark:border-slate-800">
              <span>
                Subtotal:{' '}
                <strong className="font-mono tabular-nums">
                  ${selected.financials.subtotal.toFixed(2)}
                </strong>
              </span>
              <span>
                Discount:{' '}
                <strong className="font-mono tabular-nums">
                  -${selected.financials.discount.toFixed(2)}
                </strong>
              </span>
              <span>
                Tax:{' '}
                <strong className="font-mono tabular-nums">
                  ${selected.financials.tax.toFixed(2)}
                </strong>
              </span>
              <span>
                Tip:{' '}
                <strong className="font-mono tabular-nums">
                  ${selected.financials.tip.toFixed(2)}
                </strong>
              </span>
              <span className="text-sm">
                Total:{' '}
                <strong className="font-mono tabular-nums text-teal-700 dark:text-teal-400">
                  {selected.financials.currency} ${selected.financials.total.toFixed(2)}
                </strong>
              </span>
            </div>

            <div className="mt-4">
              <button
                type="button"
                onClick={() => setShowRawOcr((v) => !v)}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-200"
              >
                <Eye className="h-3.5 w-3.5" />
                {showRawOcr ? 'Hide Raw OCR Text' : 'Inspect Raw OCR & QR Data'}
              </button>
              {showRawOcr && (
                <pre className="mt-2 max-h-48 overflow-auto rounded-lg border border-slate-200 bg-slate-50 p-3 font-mono text-xs text-slate-700 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300">
                  {selected.rawOcrText || '(No OCR text stored)'}
                  {selected.qrRawText ? `\n\nQR Decoded: ${selected.qrRawText}` : ''}
                </pre>
              )}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
              Encrypted Local Receipt Image
            </h3>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Decrypted on demand from local IndexedDB storage
            </p>
            <div className="mt-4 flex min-h-64 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              {decryptedImageUrl ? (
                <img
                  src={decryptedImageUrl}
                  alt={`Receipt from ${selected.merchant.name}`}
                  className="max-h-96 w-auto rounded object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">
                  No locally stored image attached to this record
                </span>
              )}
            </div>
          </section>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="relative flex-1 max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
            <input
              type="search"
              aria-label="Search receipts by merchant, item, or receipt number"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search merchant, item, or receipt #..."
              className="w-full rounded-lg border border-slate-200 bg-white py-2 pl-9 pr-3 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
          </div>

          <div className="flex items-center gap-1 overflow-x-auto rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
            {categories.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategoryFilter(cat)}
                className={`rounded-md px-3 py-1.5 text-xs font-medium transition-colors whitespace-nowrap ${
                  categoryFilter === cat
                    ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                    : 'text-slate-600 hover:text-slate-900 dark:text-slate-300 dark:hover:text-slate-100'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>
      </section>

      {filtered.length === 0 ? (
        <section className="rounded-xl border border-slate-200 bg-white p-10 text-center dark:border-slate-800 dark:bg-slate-900">
          <ReceiptText className="mx-auto h-8 w-8 text-slate-300 dark:text-slate-600" />
          <h2 className="mt-3 font-display text-base font-semibold text-slate-900 dark:text-slate-100">
            No matching receipts
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Scan a receipt or adjust your search filter.
          </p>
          <button
            type="button"
            onClick={onNavigateScan}
            className="mt-4 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
          >
            Go to Receipt Scanner
          </button>
        </section>
      ) : (
        <section className="overflow-hidden rounded-xl border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-slate-200 bg-slate-50 text-xs text-slate-500 dark:border-slate-800 dark:bg-slate-800/60 dark:text-slate-400">
                <tr>
                  <th className="px-4 py-3 font-medium">Merchant</th>
                  <th className="px-4 py-3 font-medium">Date</th>
                  <th className="px-4 py-3 font-medium">Items</th>
                  <th className="px-4 py-3 font-medium">Survey</th>
                  <th className="px-4 py-3 text-right font-medium">Total</th>
                  <th className="px-4 py-3 text-right font-medium">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {filtered.map((r) => (
                  <tr
                    key={r.id}
                    className="hover:bg-slate-50/70 dark:hover:bg-slate-800/40"
                  >
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => onSelectReceipt(r.id)}
                        className="text-left font-medium text-slate-900 hover:text-teal-700 dark:text-slate-100 dark:hover:text-teal-400"
                      >
                        {r.merchant.name || 'Unnamed Merchant'}
                      </button>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        {r.merchant.category} · #{r.transaction.receiptNumber || 'N/A'}
                      </p>
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                      {r.transaction.date || r.createdAt.slice(0, 10)}
                    </td>
                    <td className="px-4 py-3 font-mono text-xs text-slate-600 tabular-nums dark:text-slate-300">
                      {r.items.length}
                    </td>
                    <td className="px-4 py-3">
                      {r.survey ? (
                        <StatusText
                          tone={
                            r.survey.status === 'submitted_verified'
                              ? 'success'
                              : r.survey.status === 'blocked_captcha'
                                ? 'danger'
                                : 'accent'
                          }
                          label={r.survey.status.replace(/_/g, ' ')}
                        />
                      ) : (
                        <span className="text-xs text-slate-400">None</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right font-mono font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                      ${r.financials.total.toFixed(2)}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <div className="inline-flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => onSelectReceipt(r.id)}
                          className="rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
                        >
                          Inspect
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete receipt from ${r.merchant.name}`}
                          onClick={() => void handleDelete(r)}
                          className="rounded-md p-1.5 text-slate-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                        >
                          <Trash2 className="h-4 w-4" />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
