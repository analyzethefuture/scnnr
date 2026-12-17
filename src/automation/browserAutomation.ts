import type { SurveyInvitation } from '../types/receipt';
import { supportsDesktopCompanionAutomation } from '../services/platformAdapter';
import { evaluateSurveyUrlTrust } from '../utils/surveyDiscovery';

export interface HandoffInstructions {
  safeUrl: string;
  destinationDomain: string;
  accessCode: string | null;
  isDesktopCompanionSupported: boolean;
  copiedFactsText: string;
}

export function prepareManualBrowserHandoff(
  survey: SurveyInvitation,
  receiptSummary?: { date?: string; total?: number; storeNumber?: string }
): HandoffInstructions | null {
  const candidateUrl = survey.url || survey.qrCodeUrl;
  const trust = evaluateSurveyUrlTrust(candidateUrl);
  if (!trust.safeToOpen || !candidateUrl) {
    return null;
  }

  const lines = [
    `Merchant: ${survey.merchantName}`,
    survey.accessCode ? `Access Code: ${survey.accessCode}` : null,
    receiptSummary?.date ? `Visit Date: ${receiptSummary.date}` : null,
    receiptSummary?.total ? `Total Paid: ${receiptSummary.total.toFixed(2)}` : null,
    receiptSummary?.storeNumber ? `Store #: ${receiptSummary.storeNumber}` : null,
  ].filter(Boolean);

  return {
    safeUrl: candidateUrl,
    destinationDomain: trust.destinationDomain || 'unknown',
    accessCode: survey.accessCode,
    isDesktopCompanionSupported: supportsDesktopCompanionAutomation(),
    copiedFactsText: lines.join('\n'),
  };
}
