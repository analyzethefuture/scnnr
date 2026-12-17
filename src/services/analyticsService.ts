import type { AnalyticsSummary, ReceiptRecord, RewardRecord, SurveyInvitation } from '../types/receipt';
import { computeAnalyticsSummary } from '../utils/analyticsEngine';

export async function loadAnalyticsSummary(
  receipts: ReceiptRecord[],
  surveys: SurveyInvitation[],
  rewards: RewardRecord[]
): Promise<AnalyticsSummary> {
  try {
    const res = await fetch('/api/analytics/summary');
    if (res.ok) {
      const data = await res.json();
      if (data.summary) return data.summary as AnalyticsSummary;
    }
  } catch {
    // Offline fallback computes identically from local arrays
  }
  return computeAnalyticsSummary(receipts, surveys, rewards);
}
