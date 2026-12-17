import type {
  AnalyticsSummary,
  ReceiptRecord,
  RewardRecord,
  SurveyInvitation,
} from '../types/receipt';
import { roundCurrency } from './receiptValidation';

function getIsoWeekKey(dateStr: string): string {
  const d = new Date(`${dateStr}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return 'Unknown';
  const dayNum = d.getUTCDay() || 7;
  d.setUTCDate(d.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(d.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((d.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${d.getUTCFullYear()}-W${String(weekNo).padStart(2, '0')}`;
}

/**
 * Pure analytics engine computing observed spending, product price history,
 * duplicate purchase signals, merchant comparisons, and reward status breakdowns.
 */
export function computeAnalyticsSummary(
  receipts: ReceiptRecord[],
  surveys: SurveyInvitation[],
  rewards: RewardRecord[],
  now = new Date()
): AnalyticsSummary {
  const totalReceipts = receipts.length;
  const totalSpent = roundCurrency(receipts.reduce((s, r) => s + (r.financials.total || 0), 0));
  const totalTax = roundCurrency(receipts.reduce((s, r) => s + (r.financials.tax || 0), 0));
  const totalDiscounts = roundCurrency(
    receipts.reduce(
      (s, r) =>
        s +
        (r.financials.discount || 0) +
        r.items.reduce((isum, it) => isum + (it.discount || 0), 0),
      0
    )
  );
  const totalItems = receipts.reduce(
    (s, r) => s + r.items.reduce((isum, it) => isum + (it.quantity || 1), 0),
    0
  );

  const averageTransactionValue = totalReceipts > 0 ? roundCurrency(totalSpent / totalReceipts) : 0;
  const averageBasketSize = totalReceipts > 0 ? Math.round((totalItems / totalReceipts) * 10) / 10 : 0;

  const surveysAvailable = surveys.filter(
    (s) => s.status !== 'submitted_verified' && s.status !== 'expired'
  ).length;
  const surveysCompleted = surveys.filter((s) => s.status === 'submitted_verified').length;

  const confirmedRewards = rewards.filter(
    (r) => r.status === 'completion_confirmed' || r.status === 'issued' || r.status === 'redeemed'
  );
  const rewardsAwaitingRedemption = rewards.filter(
    (r) => r.status === 'completion_confirmed' || r.status === 'issued'
  ).length;
  const confirmedRewardValue = roundCurrency(
    confirmedRewards.reduce((s, r) => s + (r.advertisedValue || 0), 0)
  );
  const advertisedPotentialValue = roundCurrency(
    rewards
      .filter((r) => r.status === 'advertised')
      .reduce((s, r) => s + (r.advertisedValue || 0), 0)
  );

  // Time buckets
  const dailyMap = new Map<string, { amount: number; count: number }>();
  const weeklyMap = new Map<string, { amount: number; count: number }>();
  const monthlyMap = new Map<string, { amount: number; count: number }>();
  const yearlyMap = new Map<string, { amount: number; count: number }>();

  const merchantMap = new Map<string, { total: number; visits: number; items: number }>();
  const categoryMap = new Map<string, { total: number; itemCount: number }>();
  const productMap = new Map<
    string,
    {
      displayName: string;
      qty: number;
      spent: number;
      prices: number[];
      merchants: Set<string>;
      history: Array<{ date: string; price: number; merchant: string }>;
      dates: string[];
    }
  >();

  for (const r of receipts) {
    const dateKey = r.transaction.date || r.createdAt.slice(0, 10);
    const monthKey = dateKey.slice(0, 7);
    const yearKey = dateKey.slice(0, 4);
    const weekKey = getIsoWeekKey(dateKey);
    const total = r.financials.total || 0;

    for (const [map, key] of [
      [dailyMap, dateKey],
      [weeklyMap, weekKey],
      [monthlyMap, monthKey],
      [yearlyMap, yearKey],
    ] as const) {
      const cur = map.get(key) || { amount: 0, count: 0 };
      cur.amount = roundCurrency(cur.amount + total);
      cur.count += 1;
      map.set(key, cur);
    }

    const mName = r.merchant.name || 'Unknown Merchant';
    const mCur = merchantMap.get(mName) || { total: 0, visits: 0, items: 0 };
    mCur.total = roundCurrency(mCur.total + total);
    mCur.visits += 1;
    mCur.items += r.items.length;
    merchantMap.set(mName, mCur);

    if (r.items.length === 0) {
      const cat = r.merchant.category || 'General';
      const cCur = categoryMap.get(cat) || { total: 0, itemCount: 0 };
      cCur.total = roundCurrency(cCur.total + total);
      cCur.itemCount += 1;
      categoryMap.set(cat, cCur);
    } else {
      for (const item of r.items) {
        const cat = item.category || r.merchant.category || 'Uncategorized';
        const cCur = categoryMap.get(cat) || { total: 0, itemCount: 0 };
        cCur.total = roundCurrency(cCur.total + (item.lineTotal || 0));
        cCur.itemCount += item.quantity || 1;
        categoryMap.set(cat, cCur);

        const normProd = item.name.trim().toLowerCase();
        if (!normProd) continue;
        const pCur = productMap.get(normProd) || {
          displayName: item.name.trim(),
          qty: 0,
          spent: 0,
          prices: [],
          merchants: new Set<string>(),
          history: [],
          dates: [],
        };
        pCur.qty += item.quantity || 1;
        pCur.spent = roundCurrency(pCur.spent + (item.lineTotal || 0));
        const unitP = item.unitPrice > 0 ? item.unitPrice : item.lineTotal;
        if (unitP > 0) {
          pCur.prices.push(unitP);
          pCur.history.push({ date: dateKey, price: unitP, merchant: mName });
        }
        pCur.merchants.add(mName);
        pCur.dates.push(dateKey);
        productMap.set(normProd, pCur);
      }
    }
  }

  const dailySpend = Array.from(dailyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, v]) => ({ date, amount: v.amount, count: v.count }));
  const weeklySpend = Array.from(weeklyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([week, v]) => ({ week, amount: v.amount, count: v.count }));
  const monthlySpend = Array.from(monthlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([month, v]) => ({ month, amount: v.amount, count: v.count }));
  const yearlySpend = Array.from(yearlyMap.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([year, v]) => ({ year, amount: v.amount, count: v.count }));

  const spendingByMerchant = Array.from(merchantMap.entries())
    .map(([merchant, v]) => ({
      merchant,
      total: v.total,
      visits: v.visits,
      averageBasket: roundCurrency(v.total / Math.max(v.visits, 1)),
    }))
    .sort((a, b) => b.total - a.total);

  const spendingByCategory = Array.from(categoryMap.entries())
    .map(([category, v]) => ({ category, total: v.total, itemCount: v.itemCount }))
    .sort((a, b) => b.total - a.total);

  const topProducts = Array.from(productMap.values())
    .map((p) => {
      const avg = p.prices.length
        ? roundCurrency(p.prices.reduce((a, b) => a + b, 0) / p.prices.length)
        : 0;
      const min = p.prices.length ? Math.min(...p.prices) : 0;
      const max = p.prices.length ? Math.max(...p.prices) : 0;
      return {
        name: p.displayName,
        totalQuantity: p.qty,
        totalSpent: p.spent,
        averagePrice: avg,
        minPrice: min,
        maxPrice: max,
        merchants: Array.from(p.merchants),
        priceHistory: p.history.sort((a, b) => a.date.localeCompare(b.date)),
      };
    })
    .sort((a, b) => b.totalSpent - a.totalSpent)
    .slice(0, 15);

  const duplicatePurchases = Array.from(productMap.values())
    .filter((p) => p.dates.length >= 2)
    .map((p) => ({
      productName: p.displayName,
      occurrences: p.dates.length,
      dates: p.dates.sort(),
    }))
    .sort((a, b) => b.occurrences - a.occurrences);

  const merchantPriceComparisons = Array.from(productMap.values())
    .filter((p) => p.merchants.size >= 2)
    .map((p) => {
      const byMerch = new Map<string, { sum: number; count: number; lastDate: string }>();
      for (const h of p.history) {
        const cur = byMerch.get(h.merchant) || { sum: 0, count: 0, lastDate: h.date };
        cur.sum += h.price;
        cur.count += 1;
        if (h.date > cur.lastDate) cur.lastDate = h.date;
        byMerch.set(h.merchant, cur);
      }
      const offers = Array.from(byMerch.entries()).map(([merchant, v]) => ({
        merchant,
        averagePrice: roundCurrency(v.sum / v.count),
        lastDate: v.lastDate,
      }));
      const prices = offers.map((o) => o.averagePrice);
      const spread = prices.length >= 2 ? roundCurrency(Math.max(...prices) - Math.min(...prices)) : 0;
      return { productName: p.displayName, offers, spread };
    })
    .sort((a, b) => b.spread - a.spread);

  // Expiring within 14 days
  const fourteenDaysMs = 14 * 86400000;
  const expiringRewards = rewards.filter((r) => {
    if (!r.expirationDate || r.status === 'redeemed' || r.status === 'expired') return false;
    const expMs = Date.parse(r.expirationDate);
    if (Number.isNaN(expMs)) return false;
    const diff = expMs - now.getTime();
    return diff >= -86400000 && diff <= fourteenDaysMs;
  });

  const insufficientDataForInsights = totalReceipts < 2;

  return {
    totalReceipts,
    totalSpent,
    totalTax,
    totalDiscounts,
    averageTransactionValue,
    averageBasketSize,
    surveysAvailable,
    surveysCompleted,
    rewardsEarnedCount: confirmedRewards.length,
    rewardsAwaitingRedemption,
    confirmedRewardValue,
    advertisedPotentialValue,
    dailySpend,
    weeklySpend,
    monthlySpend,
    yearlySpend,
    spendingByMerchant,
    spendingByCategory,
    topProducts,
    duplicatePurchases,
    merchantPriceComparisons,
    expiringRewards,
    insufficientDataForInsights,
    observedVsEstimatedNote: insufficientDataForInsights
      ? 'At least 2 saved receipts are required before SmartReceipt AI generates comparative price or trend insights. All figures shown are directly observed from stored receipts.'
      : 'All totals, item prices, and reward counts are strictly computed from observed local receipt and verified survey records.',
  };
}
