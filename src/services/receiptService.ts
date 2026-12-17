import QRCode from 'qrcode';
import type { PrivacyPreferences, ReceiptRecord } from '../types/receipt';
import { computeSha256Hex } from './encryptionService';
import { decodeQrFromImage } from './qrService';
import { runLocalOcr } from './ocrService';
import { localVaultDb, saveEncryptedReceiptImage } from '../database/database';
import { parseReceiptOcrText } from '../utils/ocrParser';
import { findDuplicateReceipt, validateReceiptMath } from '../utils/receiptValidation';
import { discoverSurveyFromReceipt } from '../utils/surveyDiscovery';

export interface ReceiptFixturePreset {
  id: string;
  label: string;
  category: string;
  lines: string[];
  qrUrl: string | null;
}

export const RECEIPT_FIXTURE_PRESETS: ReceiptFixturePreset[] = [
  {
    id: 'maple_grocery',
    label: 'Maple Street Market (Grocery + QR Survey)',
    category: 'Grocery',
    qrUrl: `${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}/survey-sandbox/maple-market?code=MSM-8492-7710`,
    lines: [
      'MAPLE STREET MARKET',
      '420 Oakwood Ave, Toronto',
      'Store #104  Tel: 416-555-0182',
      'Date: 2026-12-14   Time: 14:22',
      'Receipt #RCP-90421  Reg: 04',
      'Cashier: Jordan',
      '--------------------------------',
      '2 x Organic Whole Milk   4.99  9.98',
      '1 x Sourdough Loaf       5.49  5.49',
      '3 x Honeycrisp Apples    1.50  4.50',
      '1 x Ground Arabica Coffee 12.99 12.99',
      '--------------------------------',
      'Subtotal: 32.96',
      'Discount: 2.00',
      'HST (13%): 4.02',
      'Total: 34.98',
      'VISA ****4821',
      '--------------------------------',
      'WIN $5 OFF NEXT $30 GROCERY PURCHASE!',
      'Scan QR or visit survey link above',
      'Survey Code: MSM-8492-7710',
      'Expires: 2026-12-31',
    ],
  },
  {
    id: 'harbor_bistro',
    label: 'Harbor Bistro (Restaurant + URL Survey)',
    category: 'Restaurant',
    qrUrl: `${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}/survey-sandbox/harbor-bistro?code=HB-552109`,
    lines: [
      'HARBOR BISTRO & GRILL',
      '88 Waterfront Pier',
      'Store #HB-02  Tel: 604-555-0144',
      'Date: 2026-12-15   Time: 19:45',
      'Receipt #INV-77310  Server: Alex',
      '--------------------------------',
      '1 x Cedar Plank Salmon   24.50  24.50',
      '2 x Sparkling Water       3.50   7.00',
      '1 x Sourdough Loaf       5.49   5.49',
      '--------------------------------',
      'Subtotal: 36.99',
      'Tax: 4.44',
      'Tip: 6.00',
      'Total: 47.43',
      'MASTERCARD ****9012',
      '--------------------------------',
      'Tell us about your meal for a Free Artisan Dessert!',
      'Survey Code: HB-552109',
      'Expires: 2026-12-30',
    ],
  },
  {
    id: 'northstar_fuel',
    label: 'Northstar Fuel (Gas + CAPTCHA Protected Sandbox)',
    category: 'Gas Station',
    qrUrl: `${typeof window !== 'undefined' ? window.location.origin : 'http://localhost:3000'}/survey-sandbox/northstar-captcha?code=NF-99301A`,
    lines: [
      'NORTHSTAR FUEL STATION',
      '1200 Highway 7 West',
      'Store #NS-19  Tel: 905-555-0199',
      'Date: 2026-12-16   Time: 08:15',
      'Receipt #TXN-33018  Pump: 07',
      '--------------------------------',
      '1 x Unleaded 87 Fuel     52.40  52.40',
      '1 x Windshield Washer     5.99   5.99',
      '--------------------------------',
      'Subtotal: 58.39',
      'Tax: 7.59',
      'Total: 65.98',
      'DEBIT ****1104',
      '--------------------------------',
      'Save 10 cents/L Fuel Discount!',
      'Survey Code: NF-99301A',
      'Expires: 2026-12-29',
    ],
  },
];

/**
 * Generates a real PNG receipt image (Data URL) with high-contrast thermal
 * receipt typography and an embedded scannable QR code so Tesseract OCR
 * and ZXing QR decoding operate on authentic image pixels.
 */
export async function generateFixtureReceiptPng(preset: ReceiptFixturePreset): Promise<string> {
  const canvas = document.createElement('canvas');
  const width = 620;
  const lineHeight = 28;
  const topPad = 40;
  const qrSize = preset.qrUrl ? 170 : 0;
  const height = topPad + preset.lines.length * lineHeight + qrSize + 80;

  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, width, height);

  ctx.fillStyle = '#0f172a';
  ctx.font = 'bold 21px "Courier New", monospace';
  preset.lines.forEach((line, idx) => {
    if (idx === 1) ctx.font = '18px "Courier New", monospace';
    ctx.fillText(line, 36, topPad + idx * lineHeight);
  });

  if (preset.qrUrl) {
    const qrCanvas = document.createElement('canvas');
    await QRCode.toCanvas(qrCanvas, preset.qrUrl, {
      width: qrSize,
      margin: 2,
      color: { dark: '#000000', light: '#ffffff' },
    });
    const qrY = topPad + preset.lines.length * lineHeight + 16;
    ctx.drawImage(qrCanvas, (width - qrSize) / 2, qrY);
  }

  return canvas.toDataURL('image/png');
}

export interface ScanWorkflowResult {
  receipt: ReceiptRecord;
  duplicateOfId: string | null;
  extractionSource: 'ai' | 'ocr';
  qrFound: boolean;
}

/**
 * Executes the 11-step receipt scanning workflow:
 * Local OCR + ZXing QR -> Optional Gemini Extraction -> Validation -> Survey Discovery.
 */
export async function processReceiptImageWorkflow(params: {
  preprocessedDataUrl: string;
  prefs: PrivacyPreferences;
  isTestFixture?: boolean;
  onStage?: (stage: string, pct: number) => void;
}): Promise<ScanWorkflowResult> {
  const { preprocessedDataUrl, prefs, isTestFixture = false, onStage } = params;

  onStage?.('Hashing receipt image & checking QR codes', 15);
  const [imageHash, qrResult] = await Promise.all([
    computeSha256Hex(preprocessedDataUrl),
    decodeQrFromImage(preprocessedDataUrl),
  ]);

  onStage?.('Running local Tesseract OCR', 35);
  const ocr = await runLocalOcr(preprocessedDataUrl, (pct) => {
    onStage?.(`Running local Tesseract OCR (${pct}%)`, 35 + Math.round(pct * 0.35));
  });

  const encryptedImageId = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  await saveEncryptedReceiptImage(encryptedImageId, preprocessedDataUrl, prefs.encryptLocalImages);

  const allowGemini = prefs.geminiEnabled && !prefs.localOcrOnly;

  onStage?.(allowGemini ? 'Extracting structured data via Gemini Vision' : 'Parsing receipt locally', 75);

  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 11000);
    const res = await fetch('/api/receipts/extract', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: controller.signal,
      body: JSON.stringify({
        ocrText: ocr.text,
        imageBase64: allowGemini ? preprocessedDataUrl : undefined,
        mimeType: 'image/png',
        qrUrl: qrResult.rawText,
        imageHash,
        encryptedImageId,
        useGemini: allowGemini,
        isTestFixture,
      }),
    }).finally(() => clearTimeout(timer));

    if (res.ok) {
      const data = await res.json();
      onStage?.('Validation complete', 100);
      return {
        receipt: data.receipt as ReceiptRecord,
        duplicateOfId: data.duplicateOfId || null,
        extractionSource: data.extractionSource || (allowGemini ? 'ai' : 'ocr'),
        qrFound: qrResult.found,
      };
    }
  } catch {
    // Offline or timeout fallback below
  }

  // Offline / Local-only deterministic extraction fallback
  onStage?.('Finalizing offline extraction', 90);
  const parsed = parseReceiptOcrText(ocr.text, prefs.defaultCurrency);
  const math = validateReceiptMath(parsed.items, parsed.financials);
  const id = `rcpt_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
  const now = new Date().toISOString();

  const baseReceipt: ReceiptRecord = {
    id,
    imageHash,
    encryptedImageId,
    rawOcrText: ocr.text,
    qrRawText: qrResult.rawText,
    merchant: parsed.merchant,
    transaction: parsed.transaction,
    items: parsed.items,
    financials: parsed.financials,
    survey: null,
    fieldConfidence: parsed.fieldConfidence,
    warnings: [...parsed.warnings, ...math.warnings, ...qrResult.warnings],
    validationPassed: math.passed,
    isTestFixture,
    createdAt: now,
    updatedAt: now,
  };

  if (parsed.rawSurveyUrl || qrResult.rawText || parsed.accessCode) {
    const providers = await localVaultDb.getProviders();
    baseReceipt.survey = discoverSurveyFromReceipt(
      {
        ...baseReceipt,
        survey: {
          id: `srv_${id}`,
          receiptId: id,
          merchantName: baseReceipt.merchant.name,
          url: parsed.rawSurveyUrl,
          qrCodeUrl: qrResult.rawText,
          destinationDomain: null,
          providerId: null,
          providerName: 'Pending',
          accessCode: parsed.accessCode,
          validationNumber: parsed.validationNumber,
          expirationDate: parsed.expirationDate,
          advertisedIncentive: parsed.advertisedIncentive,
          isTrustworthyDomain: false,
          isSimulatedSandbox: false,
          capability: 'browser_handoff',
          status: 'discovered',
          confirmationNumber: null,
          rewardInstructions: null,
          completedAt: null,
          discoveredAt: now,
          source: qrResult.found ? 'qr' : 'ocr',
          confidence: qrResult.found ? 'high' : 'medium',
        },
      },
      providers
    );
  }

  const existing = await localVaultDb.listReceipts();
  const duplicate = findDuplicateReceipt(
    {
      imageHash,
      merchantName: baseReceipt.merchant.name,
      date: baseReceipt.transaction.date,
      total: baseReceipt.financials.total,
      receiptNumber: baseReceipt.transaction.receiptNumber,
    },
    existing
  );

  onStage?.('Ready for review', 100);
  return {
    receipt: baseReceipt,
    duplicateOfId: duplicate?.id || null,
    extractionSource: 'ocr',
    qrFound: qrResult.found,
  };
}
