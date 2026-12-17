import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import {
  deleteReceiptDb,
  getDb,
  getReceiptByIdDb,
  getSurveySessionDb,
  listReceiptsDb,
  listRewardsDb,
  purgeAllDb,
  saveReceiptDb,
  saveSurveySessionDb,
  upsertSurveyDb,
} from '../../server/db/sqliteDb.ts';
import { normalizeAndValidateReceipt } from '../../server/services/receiptProcessor.ts';
import { executeAuthorizedSurveySubmission } from '../../server/services/automationBridge.ts';
import { parseReceiptOcrText } from '../../src/utils/ocrParser.ts';
import { GROCERY_QR_OCR } from '../fixtures/receiptFixtures.ts';

describe('SQLite Local Vault & Simulated Survey Integration', () => {
  beforeAll(() => {
    getDb();
    purgeAllDb();
  });

  afterAll(() => {
    purgeAllDb();
  });

  it('persists receipt, discovers survey, executes authorized sandbox submission, and cleans up', async () => {
    const parsed = parseReceiptOcrText(GROCERY_QR_OCR, 'CAD');
    const qrUrl = 'http://localhost:3000/survey-sandbox/maple-market?code=MSM-8492-7710';

    const { receipt } = normalizeAndValidateReceipt({
      id: 'rcpt_int_test_1',
      imageHash: 'hash_int_1',
      encryptedImageId: null,
      rawOcrText: GROCERY_QR_OCR,
      qrRawText: qrUrl,
      extracted: {
        merchant: parsed.merchant,
        transaction: parsed.transaction,
        items: parsed.items,
        financials: parsed.financials,
        survey: {
          url: qrUrl,
          qrCodeUrl: qrUrl,
          accessCode: 'MSM-8492-7710',
          expirationDate: '2026-12-31',
          reward: '$5 Off Next $30 Grocery Purchase',
        },
      },
      source: 'ocr',
      isTestFixture: true,
    });

    const saved = saveReceiptDb(receipt);
    expect(saved.id).toBe('rcpt_int_test_1');
    expect(saved.survey?.accessCode).toBe('MSM-8492-7710');
    expect(listReceiptsDb().length).toBe(1);
    expect(listRewardsDb()[0]?.status).toBe('advertised');

    // Prepare and submit simulated survey
    const survey = saved.survey!;
    const session = {
      surveyId: survey.id,
      receiptId: saved.id,
      providerName: survey.providerName,
      destinationUrl: survey.url!,
      destinationDomain: 'localhost',
      isSimulatedSandbox: true,
      hasCaptcha: false,
      hasAntiBotBlock: false,
      questions: [
        {
          id: 'q_access_code',
          prompt: 'Receipt Survey Access Code',
          type: 'text' as const,
          category: 'transaction_fact' as const,
          required: true,
          userAnswer: 'MSM-8492-7710',
        },
      ],
      userFeedbackNotes: '',
      authorizationGranted: true,
      authorizationScope: 'single_submission' as const,
      authorizedAt: new Date().toISOString(),
      idempotencyKey: 'idem_int_1',
      status: 'authorized' as const,
      confirmationNumber: null,
      rewardInstructions: null,
      errorMessage: null,
    };

    saveSurveySessionDb(session);
    const submitResult = await executeAuthorizedSurveySubmission(session, 10);
    expect(submitResult.verified).toBe(true);
    expect(submitResult.confirmationNumber).toMatch(/^CONF-MAP-/);

    upsertSurveyDb({
      ...survey,
      status: 'submitted_verified',
      confirmationNumber: submitResult.confirmationNumber,
    });

    expect(getSurveySessionDb(survey.id)).not.toBeNull();
    expect(getReceiptByIdDb('rcpt_int_test_1')?.survey?.status).toBe('submitted_verified');
    expect(deleteReceiptDb('rcpt_int_test_1')).toBe(true);
    expect(listReceiptsDb().length).toBe(0);
  });
});
