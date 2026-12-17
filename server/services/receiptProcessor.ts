import type {
  FieldProvenance,
  ReceiptItem,
  ReceiptRecord,
  SurveyInvitation,
} from '../../src/types/receipt.ts';
import {
  findDuplicateReceipt,
  roundCurrency,
  sanitizeUntrustedText,
  validateReceiptMath,
} from '../../src/utils/receiptValidation.ts';
import { discoverSurveyFromReceipt } from '../../src/utils/surveyDiscovery.ts';
import { listProvidersDb, listReceiptsDb } from '../db/sqliteDb.ts';

export interface StructuredAiReceiptPayload {
  merchant?: {
    name?: string;
    address?: string;
    phone?: string;
    storeNumber?: string;
    category?: string;
  };
  transaction?: {
    receiptNumber?: string;
    date?: string;
    time?: string;
    cashier?: string;
    register?: string;
    paymentMethod?: string;
    currency?: string;
  };
  items?: Array<{
    name?: string;
    quantity?: number;
    unitPrice?: number;
    lineTotal?: number;
    category?: string;
    discount?: number;
  }>;
  financials?: {
    subtotal?: number;
    tax?: number;
    discount?: number;
    tip?: number;
    total?: number;
  };
  survey?: {
    url?: string | null;
    qrCodeUrl?: string | null;
    accessCode?: string | null;
    validationNumber?: string | null;
    expirationDate?: string | null;
    reward?: string | null;
  };
  confidence?: Record<string, number>;
  warnings?: string[];
}

export function normalizeAndValidateReceipt(params: {
  id?: string;
  imageHash: string;
  encryptedImageId: string | null;
  rawOcrText: string;
  qrRawText: string | null;
  extracted: StructuredAiReceiptPayload;
  source: 'ai' | 'ocr';
  isTestFixture?: boolean;
}): {
  receipt: ReceiptRecord;
  duplicateOf: ReceiptRecord | null;
} {
  const now = new Date().toISOString();
  const id = params.id || `rcpt_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  const ext = params.extracted;

  const items: ReceiptItem[] = (ext.items || [])
    .filter((it) => it && typeof it.name === 'string' && it.name.trim().length > 0)
    .map((it, idx) => ({
      id: `${id}_item_${idx + 1}`,
      name: sanitizeUntrustedText(it.name || '', 120),
      quantity: Number.isFinite(Number(it.quantity)) && Number(it.quantity) > 0 ? Number(it.quantity) : 1,
      unitPrice: roundCurrency(Number(it.unitPrice) || 0),
      lineTotal: roundCurrency(Number(it.lineTotal) || 0),
      category: sanitizeUntrustedText(it.category || 'Merchandise', 60),
      discount: roundCurrency(Number(it.discount) || 0),
      source: params.source,
      confidence: (ext.confidence?.items ?? 0.8) >= 0.8 ? 'high' : 'medium',
    }));

  const financials = {
    subtotal: roundCurrency(Number(ext.financials?.subtotal) || 0),
    tax: roundCurrency(Number(ext.financials?.tax) || 0),
    tip: roundCurrency(Number(ext.financials?.tip) || 0),
    discount: roundCurrency(Number(ext.financials?.discount) || 0),
    total: roundCurrency(Number(ext.financials?.total) || 0),
    currency: sanitizeUntrustedText(ext.transaction?.currency || 'USD', 8) || 'USD',
  };

  const mathCheck = validateReceiptMath(items, financials);
  const warnings = [...(ext.warnings || []), ...mathCheck.warnings];

  const baseReceipt: ReceiptRecord = {
    id,
    imageHash: params.imageHash,
    encryptedImageId: params.encryptedImageId,
    rawOcrText: sanitizeUntrustedText(params.rawOcrText, 16000),
    qrRawText: params.qrRawText ? sanitizeUntrustedText(params.qrRawText, 2048) : null,
    merchant: {
      name: sanitizeUntrustedText(ext.merchant?.name || '', 120),
      address: sanitizeUntrustedText(ext.merchant?.address || '', 200),
      phone: sanitizeUntrustedText(ext.merchant?.phone || '', 40),
      storeNumber: sanitizeUntrustedText(ext.merchant?.storeNumber || '', 40),
      category: sanitizeUntrustedText(ext.merchant?.category || 'General Retail', 60),
    },
    transaction: {
      receiptNumber: sanitizeUntrustedText(ext.transaction?.receiptNumber || '', 60),
      date: sanitizeUntrustedText(ext.transaction?.date || '', 24),
      time: sanitizeUntrustedText(ext.transaction?.time || '', 24),
      cashier: sanitizeUntrustedText(ext.transaction?.cashier || '', 60),
      register: sanitizeUntrustedText(ext.transaction?.register || '', 40),
      paymentMethod: sanitizeUntrustedText(ext.transaction?.paymentMethod || '', 60),
      currency: financials.currency,
    },
    items,
    financials,
    survey: null,
    fieldConfidence: buildConfidenceMap(ext.confidence || {}, params.source),
    warnings,
    validationPassed: mathCheck.passed,
    isTestFixture: Boolean(params.isTestFixture),
    createdAt: now,
    updatedAt: now,
  };

  // Build candidate survey before discovery
  const candidateUrl = ext.survey?.url || null;
  const candidateQr = ext.survey?.qrCodeUrl || params.qrRawText || null;
  if (candidateUrl || candidateQr || ext.survey?.accessCode) {
    const preSurvey: SurveyInvitation = {
      id: `srv_${id}`,
      receiptId: id,
      merchantName: baseReceipt.merchant.name,
      url: candidateUrl ? sanitizeUntrustedText(candidateUrl, 1024) : null,
      qrCodeUrl: candidateQr ? sanitizeUntrustedText(candidateQr, 1024) : null,
      destinationDomain: null,
      providerId: null,
      providerName: 'Pending Discovery',
      accessCode: ext.survey?.accessCode ? sanitizeUntrustedText(ext.survey.accessCode, 80) : null,
      validationNumber: ext.survey?.validationNumber
        ? sanitizeUntrustedText(ext.survey.validationNumber, 80)
        : null,
      expirationDate: ext.survey?.expirationDate
        ? sanitizeUntrustedText(ext.survey.expirationDate, 40)
        : null,
      advertisedIncentive: ext.survey?.reward ? sanitizeUntrustedText(ext.survey.reward, 200) : null,
      isTrustworthyDomain: false,
      isSimulatedSandbox: false,
      capability: 'browser_handoff',
      status: 'discovered',
      confirmationNumber: null,
      rewardInstructions: null,
      completedAt: null,
      discoveredAt: now,
      source: candidateQr ? 'qr' : params.source,
      confidence: candidateQr ? 'high' : 'medium',
    };
    baseReceipt.survey = preSurvey;
    const providers = listProvidersDb();
    baseReceipt.survey = discoverSurveyFromReceipt(baseReceipt, providers);
  }

  const existing = listReceiptsDb();
  const duplicateOf = findDuplicateReceipt(
    {
      imageHash: baseReceipt.imageHash,
      merchantName: baseReceipt.merchant.name,
      date: baseReceipt.transaction.date,
      total: baseReceipt.financials.total,
      receiptNumber: baseReceipt.transaction.receiptNumber,
    },
    existing
  );

  if (duplicateOf) {
    warnings.push(
      `Possible duplicate of existing receipt ${duplicateOf.id} (${duplicateOf.merchant.name} on ${duplicateOf.transaction.date}).`
    );
    baseReceipt.warnings = warnings;
  }

  return { receipt: baseReceipt, duplicateOf };
}

function buildConfidenceMap(
  scores: Record<string, number>,
  source: 'ai' | 'ocr'
): Record<string, FieldProvenance> {
  const toLevel = (s: number): FieldProvenance['confidence'] =>
    s >= 0.8 ? 'high' : s >= 0.5 ? 'medium' : 'low';
  const result: Record<string, FieldProvenance> = {};
  for (const [k, v] of Object.entries(scores)) {
    const num = typeof v === 'number' ? Math.max(0, Math.min(1, v)) : 0.7;
    result[k] = { confidence: toLevel(num), score: num, source };
  }
  return result;
}
