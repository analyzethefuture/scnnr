import { describe, expect, it } from 'vitest';
import {
  findDuplicateReceipt,
  sanitizeUntrustedText,
  validateImageFileFormat,
  validateReceiptMath,
} from '../../src/utils/receiptValidation';
import { parseReceiptOcrText } from '../../src/utils/ocrParser';
import {
  discoverSurveyFromReceipt,
  evaluateSurveyUrlTrust,
  isSurveyExpired,
} from '../../src/utils/surveyDiscovery';
import {
  applyVerifiedTransactionFacts,
  canAuthorizeSurveySubmission,
  validateSurveyAnswers,
} from '../../src/utils/surveyAnswering';
import { computeAnalyticsSummary } from '../../src/utils/analyticsEngine';
import {
  DAMAGED_RECEIPT_OCR,
  GAS_STATION_OCR,
  GROCERY_QR_OCR,
  RESTAURANT_URL_OCR,
  RETAIL_STORE_OCR,
} from '../fixtures/receiptFixtures';
import type { ReceiptRecord, RewardRecord, SurveyQuestion, SurveySession } from '../../src/types/receipt';

describe('Receipt Validation & Format Checks', () => {
  it('accepts JPG, JPEG, PNG, HEIC, and PDF and rejects unsupported types', () => {
    expect(validateImageFileFormat('photo.jpg', 'image/jpeg').valid).toBe(true);
    expect(validateImageFileFormat('photo.HEIC', 'image/heic').format).toBe('heic');
    expect(validateImageFileFormat('invoice.pdf', 'application/pdf').format).toBe('pdf');
    expect(validateImageFileFormat('malware.exe', 'application/x-msdownload').valid).toBe(false);
  });

  it('sanitizes untrusted script tags from receipt text', () => {
    const dirty = 'Maple Market <script>alert(1)</script> Total 12.00';
    expect(sanitizeUntrustedText(dirty)).toBe('Maple Market alert(1) Total 12.00');
  });

  it('validates accurate receipt math and flags mismatches', () => {
    const parsed = parseReceiptOcrText(GROCERY_QR_OCR, 'CAD');
    const ok = validateReceiptMath(parsed.items, parsed.financials);
    expect(ok.passed).toBe(true);
    expect(ok.warnings.length).toBe(0);

    const bad = validateReceiptMath(parsed.items, { ...parsed.financials, total: 99.99 });
    expect(bad.passed).toBe(false);
    expect(bad.discrepancy).toBeGreaterThan(60);
  });

  it('detects duplicate receipts by image hash or merchant+date+total', () => {
    const existing: ReceiptRecord[] = [
      {
        id: 'rcpt_1',
        imageHash: 'abc123',
        encryptedImageId: null,
        rawOcrText: '',
        qrRawText: null,
        merchant: { name: 'Maple Street Market', address: '', phone: '', storeNumber: '104', category: 'Grocery' },
        transaction: { receiptNumber: 'RCP-90421', date: '2026-12-14', time: '14:22', cashier: '', register: '', paymentMethod: 'VISA', currency: 'CAD' },
        items: [],
        financials: { subtotal: 32.96, tax: 4.02, tip: 0, discount: 2, total: 34.98, currency: 'CAD' },
        survey: null,
        fieldConfidence: {},
        warnings: [],
        validationPassed: true,
        isTestFixture: true,
        createdAt: '2026-12-14T15:00:00Z',
        updatedAt: '2026-12-14T15:00:00Z',
      },
    ];

    expect(
      findDuplicateReceipt(
        { imageHash: 'abc123', merchantName: 'Other', date: '', total: 0, receiptNumber: '' },
        existing
      )?.id
    ).toBe('rcpt_1');

    expect(
      findDuplicateReceipt(
        {
          imageHash: 'different',
          merchantName: 'Maple Street Market',
          date: '2026-12-14',
          total: 34.98,
          receiptNumber: 'RCP-90421',
        },
        existing
      )?.id
    ).toBe('rcpt_1');
  });
});

describe('Local OCR Parser across Receipt Fixtures', () => {
  it('extracts grocery, restaurant, gas, and flags damaged receipts', () => {
    const grocery = parseReceiptOcrText(GROCERY_QR_OCR);
    expect(grocery.merchant.name).toBe('MAPLE STREET MARKET');
    expect(grocery.merchant.storeNumber).toBe('104');
    expect(grocery.items.length).toBe(4);
    expect(grocery.financials.total).toBe(34.98);
    expect(grocery.accessCode).toBe('MSM-8492-7710');

    const restaurant = parseReceiptOcrText(RESTAURANT_URL_OCR);
    expect(restaurant.financials.tip).toBe(6);
    expect(restaurant.rawSurveyUrl).toContain('harbor-bistro');

    const gas = parseReceiptOcrText(GAS_STATION_OCR);
    expect(gas.merchant.category).toBe('Gas & Fuel');
    expect(gas.financials.total).toBe(65.98);

    const damaged = parseReceiptOcrText(DAMAGED_RECEIPT_OCR);
    expect(damaged.warnings.length).toBeGreaterThan(0);
  });
});

describe('Survey Discovery, URL Trust & Honest Answering', () => {
  it('blocks unsafe URL schemes and private SSRF metadata hosts', () => {
    expect(evaluateSurveyUrlTrust('javascript:alert(1)').safeToOpen).toBe(false);
    expect(evaluateSurveyUrlTrust('http://169.254.169.254/latest').safeToOpen).toBe(false);
    const unknown = evaluateSurveyUrlTrust('https://unknown-retail-survey.example.com/feedback');
    expect(unknown.safeToOpen).toBe(true);
    expect(unknown.isTrustworthy).toBe(false);
  });

  it('discovers provider from QR and detects expired surveys', () => {
    const discovered = discoverSurveyFromReceipt({
      id: 'rcpt_1',
      merchant: { name: 'Maple Street Market', address: '', phone: '', storeNumber: '104', category: 'Grocery' },
      qrRawText: 'http://localhost:3000/survey-sandbox/maple-market?code=MSM-8492-7710',
      rawOcrText: GROCERY_QR_OCR,
      survey: null,
    });
    expect(discovered).not.toBeNull();
    expect(discovered?.isSimulatedSandbox).toBe(true);
    expect(discovered?.capability).toBe('desktop_companion');

    const retail = discoverSurveyFromReceipt({
      id: 'rcpt_retail',
      merchant: { name: 'Northern Hardware Co', address: '', phone: '', storeNumber: '', category: 'General Retail' },
      qrRawText: null,
      rawOcrText: RETAIL_STORE_OCR,
      survey: null,
    });
    expect(retail?.capability).toBe('browser_handoff');
    expect(isSurveyExpired('2020-01-01')).toBe(true);
    expect(isSurveyExpired('2099-12-31')).toBe(false);
  });

  it('auto-fills Category 1 transaction facts ONLY and never fabricates Category 2 experience', () => {
    const receipt: ReceiptRecord = {
      id: 'rcpt_1',
      imageHash: 'h1',
      encryptedImageId: null,
      rawOcrText: GROCERY_QR_OCR,
      qrRawText: null,
      merchant: { name: 'Maple Street Market', address: '', phone: '', storeNumber: '104', category: 'Grocery' },
      transaction: { receiptNumber: 'RCP-90421', date: '2026-12-14', time: '14:22', cashier: 'Jordan', register: '04', paymentMethod: 'VISA', currency: 'CAD' },
      items: [],
      financials: { subtotal: 32.96, tax: 4.02, tip: 0, discount: 2, total: 34.98, currency: 'CAD' },
      survey: {
        id: 'srv_1',
        receiptId: 'rcpt_1',
        merchantName: 'Maple Street Market',
        url: 'http://localhost:3000/survey-sandbox/maple-market',
        qrCodeUrl: null,
        destinationDomain: 'localhost',
        providerId: 'sandbox_maple_market',
        providerName: 'Maple Street Market Feedback',
        accessCode: 'MSM-8492-7710',
        validationNumber: null,
        expirationDate: '2026-12-31',
        advertisedIncentive: '$5 Off',
        isTrustworthyDomain: true,
        isSimulatedSandbox: true,
        capability: 'desktop_companion',
        status: 'ready',
        confirmationNumber: null,
        rewardInstructions: null,
        completedAt: null,
        discoveredAt: '2026-12-14T15:00:00Z',
        source: 'qr',
        confidence: 'high',
      },
      fieldConfidence: {},
      warnings: [],
      validationPassed: true,
      isTestFixture: true,
      createdAt: '2026-12-14T15:00:00Z',
      updatedAt: '2026-12-14T15:00:00Z',
    };

    const questions: SurveyQuestion[] = [
      { id: 'q_code', prompt: 'Receipt Survey Access Code', type: 'text', category: 'transaction_fact', required: true },
      { id: 'q_date', prompt: 'Date of Store Visit', type: 'date', category: 'transaction_fact', required: true },
      { id: 'q_total', prompt: 'Total Amount Paid on Receipt', type: 'number', category: 'transaction_fact', required: true },
      { id: 'q_sat', prompt: 'Overall Satisfaction', type: 'rating', category: 'customer_experience', required: true },
    ];

    const filled = applyVerifiedTransactionFacts(questions, receipt);
    expect(filled[0].userAnswer).toBe('MSM-8492-7710');
    expect(filled[1].userAnswer).toBe('2026-12-14');
    expect(filled[2].userAnswer).toBe('34.98');
    expect(filled[3].userAnswer).toBeUndefined();

    const invalidCheck = validateSurveyAnswers(filled);
    expect(invalidCheck.valid).toBe(false);
    expect(invalidCheck.missingRequiredQuestionIds).toContain('q_sat');

    const captchaSession: SurveySession = {
      surveyId: 'srv_1',
      receiptId: 'rcpt_1',
      providerName: 'Test',
      destinationUrl: 'http://localhost:3000/survey-sandbox/northstar-captcha',
      destinationDomain: 'localhost',
      isSimulatedSandbox: true,
      hasCaptcha: true,
      hasAntiBotBlock: false,
      questions: filled.map((q) => (q.id === 'q_sat' ? { ...q, userAnswer: '5' } : q)),
      userFeedbackNotes: '',
      authorizationGranted: false,
      authorizationScope: 'none',
      authorizedAt: null,
      idempotencyKey: 'k1',
      status: 'blocked_captcha',
      confirmationNumber: null,
      rewardInstructions: null,
      errorMessage: null,
    };
    expect(canAuthorizeSurveySubmission(captchaSession).allowed).toBe(false);
  });
});

describe('Analytics Engine & Multi-Merchant Comparisons', () => {
  it('flags insufficient data below 2 receipts and detects cross-merchant price differences', () => {
    const r1: ReceiptRecord = {
      id: 'r1',
      imageHash: 'h1',
      encryptedImageId: null,
      rawOcrText: '',
      qrRawText: null,
      merchant: { name: 'Maple Market', address: '', phone: '', storeNumber: '', category: 'Grocery' },
      transaction: { receiptNumber: '1', date: '2026-12-14', time: '10:00', cashier: '', register: '', paymentMethod: 'VISA', currency: 'USD' },
      items: [
        { id: 'i1', name: 'Sourdough Loaf', quantity: 1, unitPrice: 5.49, lineTotal: 5.49, category: 'Groceries', discount: 0, source: 'ocr', confidence: 'high' },
      ],
      financials: { subtotal: 5.49, tax: 0, tip: 0, discount: 0, total: 5.49, currency: 'USD' },
      survey: null,
      fieldConfidence: {},
      warnings: [],
      validationPassed: true,
      isTestFixture: true,
      createdAt: '2026-12-14T10:00:00Z',
      updatedAt: '2026-12-14T10:00:00Z',
    };

    const single = computeAnalyticsSummary([r1], [], []);
    expect(single.insufficientDataForInsights).toBe(true);

    const r2: ReceiptRecord = {
      ...r1,
      id: 'r2',
      merchant: { name: 'Harbor Bistro', address: '', phone: '', storeNumber: '', category: 'Dining' },
      transaction: { ...r1.transaction, date: '2026-12-15' },
      items: [
        { id: 'i2', name: 'Sourdough Loaf', quantity: 1, unitPrice: 6.99, lineTotal: 6.99, category: 'Dining', discount: 0, source: 'ocr', confidence: 'high' },
      ],
      financials: { subtotal: 6.99, tax: 0, tip: 0, discount: 0, total: 6.99, currency: 'USD' },
    };

    const rewards: RewardRecord[] = [
      {
        id: 'rw1',
        receiptId: 'r1',
        surveyId: 's1',
        providerName: 'Maple Market',
        category: 'coupon',
        description: '$5 Off',
        advertisedValue: 5,
        currency: 'USD',
        rewardCode: 'CONF-123',
        confirmationReference: 'CONF-123',
        status: 'issued',
        earnedDate: '2026-12-14',
        expirationDate: '2026-12-25',
        redemptionInstructions: 'Show code',
        redeemedAt: null,
        createdAt: '2026-12-14T10:00:00Z',
      },
    ];

    const multi = computeAnalyticsSummary([r1, r2], [], rewards, new Date('2026-12-17T00:00:00Z'));
    expect(multi.insufficientDataForInsights).toBe(false);
    expect(multi.totalSpent).toBe(12.48);
    expect(multi.duplicatePurchases.length).toBe(1);
    expect(multi.merchantPriceComparisons.length).toBe(1);
    expect(multi.merchantPriceComparisons[0].spread).toBe(1.5);
    expect(multi.expiringRewards.length).toBe(1);
  });
});
