import type {
  ProviderRegistryEntry,
  ReceiptRecord,
  SurveyInvitation,
  SurveyProviderCapability,
} from '../types/receipt';
import { DEFAULT_PROVIDER_REGISTRY, matchProviderInRegistry } from '../automation/providerRegistry';
import { sanitizeUntrustedText } from './receiptValidation';

export interface UrlTrustEvaluation {
  valid: boolean;
  safeToOpen: boolean;
  scheme: string;
  destinationDomain: string | null;
  isLocalSandbox: boolean;
  isTrustworthy: boolean;
  warnings: string[];
}

const BLOCKED_PRIVATE_HOST_REGEX =
  /^(169\.254\.\d+\.\d+|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+|0\.0\.0\.0)$/;

/**
 * Validates survey URLs from untrusted OCR or QR inputs.
 * Blocks dangerous schemes (javascript:, data:, file:) and private metadata IPs.
 */
export function evaluateSurveyUrlTrust(
  rawUrl: string | null,
  registry: ProviderRegistryEntry[] = DEFAULT_PROVIDER_REGISTRY
): UrlTrustEvaluation {
  if (!rawUrl || !rawUrl.trim()) {
    return {
      valid: false,
      safeToOpen: false,
      scheme: '',
      destinationDomain: null,
      isLocalSandbox: false,
      isTrustworthy: false,
      warnings: ['No survey URL provided.'],
    };
  }

  const trimmed = sanitizeUntrustedText(rawUrl, 2048);
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return {
      valid: false,
      safeToOpen: false,
      scheme: '',
      destinationDomain: null,
      isLocalSandbox: false,
      isTrustworthy: false,
      warnings: ['Malformed survey URL cannot be parsed.'],
    };
  }

  const scheme = parsed.protocol.toLowerCase();
  if (scheme !== 'https:' && scheme !== 'http:') {
    return {
      valid: false,
      safeToOpen: false,
      scheme,
      destinationDomain: parsed.hostname,
      isLocalSandbox: false,
      isTrustworthy: false,
      warnings: [`Blocked unsafe URL scheme "${scheme}". Only http/https destinations are allowed.`],
    };
  }

  const host = parsed.hostname.toLowerCase();
  if (BLOCKED_PRIVATE_HOST_REGEX.test(host)) {
    return {
      valid: false,
      safeToOpen: false,
      scheme,
      destinationDomain: host,
      isLocalSandbox: false,
      isTrustworthy: false,
      warnings: ['Blocked private or link-local network address.'],
    };
  }

  const isLocalSandbox =
    (host === 'localhost' || host === '127.0.0.1') &&
    (parsed.pathname.startsWith('/survey-sandbox/') ||
      parsed.pathname.startsWith('/api/surveys/simulate/'));

  const warnings: string[] = [];
  if (scheme === 'http:' && !isLocalSandbox) {
    warnings.push('Survey URL uses unencrypted HTTP. Proceed with caution or prefer HTTPS.');
  }

  const matchedProvider = matchProviderInRegistry(trimmed, registry);
  const isTrustworthy = Boolean(isLocalSandbox || (matchedProvider && scheme === 'https:'));

  if (!matchedProvider) {
    warnings.push(
      `Unknown survey provider domain (${host}). Automation is disabled for unrecognized sites; manual browser handoff is available.`
    );
  }

  return {
    valid: true,
    safeToOpen: true,
    scheme,
    destinationDomain: host,
    isLocalSandbox,
    isTrustworthy,
    warnings,
  };
}

export function isSurveyExpired(expirationDate: string | null, referenceDate = new Date()): boolean {
  if (!expirationDate) return false;
  const parsed = Date.parse(expirationDate);
  if (Number.isNaN(parsed)) return false;
  // End of expiration day
  const expEnd = new Date(parsed);
  expEnd.setHours(23, 59, 59, 999);
  return referenceDate.getTime() > expEnd.getTime();
}

export function discoverSurveyFromReceipt(
  receipt: Pick<ReceiptRecord, 'id' | 'merchant' | 'qrRawText' | 'rawOcrText' | 'survey'>,
  registry: ProviderRegistryEntry[] = DEFAULT_PROVIDER_REGISTRY
): SurveyInvitation | null {
  const existing = receipt.survey;
  const qrUrl =
    existing?.qrCodeUrl ||
    (receipt.qrRawText && /^https?:\/\//i.test(receipt.qrRawText.trim())
      ? receipt.qrRawText.trim()
      : null);
  const textUrlMatch = receipt.rawOcrText.match(/https?:\/\/[^\s"'<>]+/i);
  const candidateUrl = existing?.url || qrUrl || (textUrlMatch ? textUrlMatch[0] : null);

  if (!candidateUrl && !existing?.accessCode) {
    return null;
  }

  const trust = evaluateSurveyUrlTrust(candidateUrl, registry);
  const matched = candidateUrl ? matchProviderInRegistry(candidateUrl, registry) : null;

  let capability: SurveyProviderCapability = 'manual_only';
  if (matched) {
    capability = matched.capabilities.includes('desktop_companion')
      ? 'desktop_companion'
      : matched.capabilities[0] || 'browser_handoff';
  } else if (trust.valid) {
    capability = 'browser_handoff';
  }

  const expired = isSurveyExpired(existing?.expirationDate || null);

  return {
    id: existing?.id || `srv_${receipt.id}`,
    receiptId: receipt.id,
    merchantName: receipt.merchant.name || 'Unknown Merchant',
    url: candidateUrl,
    qrCodeUrl: qrUrl,
    destinationDomain: trust.destinationDomain,
    providerId: matched?.id || null,
    providerName: matched?.providerName || (trust.destinationDomain ? `Unverified (${trust.destinationDomain})` : 'Unknown Provider'),
    accessCode: existing?.accessCode || null,
    validationNumber: existing?.validationNumber || null,
    expirationDate: existing?.expirationDate || null,
    advertisedIncentive: existing?.advertisedIncentive || null,
    isTrustworthyDomain: trust.isTrustworthy,
    isSimulatedSandbox: trust.isLocalSandbox,
    capability,
    status: expired ? 'expired' : existing?.status || (capability === 'desktop_companion' ? 'ready' : 'handoff_required'),
    confirmationNumber: existing?.confirmationNumber || null,
    rewardInstructions: existing?.rewardInstructions || null,
    completedAt: existing?.completedAt || null,
    discoveredAt: existing?.discoveredAt || new Date().toISOString(),
    source: qrUrl ? 'qr' : existing?.source || 'ocr',
    confidence: qrUrl ? 'high' : existing?.confidence || 'medium',
  };
}
