import { Router } from 'express';
import type { ReceiptRecord } from '../../src/types/receipt.ts';
import {
  deleteReceiptDb,
  getPreferencesDb,
  getReceiptByIdDb,
  listReceiptsDb,
  logActivity,
  saveReceiptDb,
} from '../db/sqliteDb.ts';
import { extractReceiptData } from '../services/geminiServer.ts';
import { normalizeAndValidateReceipt } from '../services/receiptProcessor.ts';
import { parseReceiptOcrText } from '../../src/utils/ocrParser.ts';
import { findDuplicateReceipt, validateReceiptMath } from '../../src/utils/receiptValidation.ts';

export const receiptRoutes = Router();

receiptRoutes.get('/', (_req, res) => {
  try {
    const receipts = listReceiptsDb();
    res.json({ receipts });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'DB_READ_ERROR',
        message: err instanceof Error ? err.message : 'Failed to load receipts.',
        recoverySteps: ['Retry loading receipts or inspect local SQLite vault.'],
      },
    });
  }
});

receiptRoutes.post('/extract', async (req, res) => {
  try {
    const {
      ocrText = '',
      imageBase64,
      mimeType,
      qrUrl = null,
      imageHash = '',
      encryptedImageId = null,
      useGemini = true,
      isTestFixture = false,
    } = req.body || {};

    if (!ocrText && !imageBase64) {
      res.status(400).json({
        error: {
          code: 'UNREADABLE_RECEIPT',
          message: 'No receipt image or OCR text was provided for extraction.',
          recoverySteps: ['Upload a JPG, PNG, HEIC, or PDF receipt or capture a clearer photo.'],
        },
      });
      return;
    }

    const prefs = getPreferencesDb();
    const allowGemini = Boolean(useGemini && prefs.geminiEnabled && !prefs.localOcrOnly);

    let extractedPayload;
    let source: 'ai' | 'ocr' = 'ocr';
    let geminiWarning: string | null = null;

    if (allowGemini) {
      try {
        extractedPayload = await extractReceiptData({
          ocrText,
          imageBase64,
          mimeType,
          qrUrl,
        });
        source = 'ai';
        logActivity('ai', 'Gemini receipt extraction', 'Structured JSON extraction completed.', 'ok');
      } catch (err) {
        geminiWarning =
          err instanceof Error
            ? `Gemini extraction unavailable (${err.message}). Fell back to local OCR parser.`
            : 'Gemini extraction unavailable. Fell back to local OCR parser.';
        logActivity('ai', 'Gemini fallback to local OCR', geminiWarning, 'warning');
      }
    }

    if (!extractedPayload) {
      const local = parseReceiptOcrText(ocrText || '', prefs.defaultCurrency || 'USD');
      extractedPayload = {
        merchant: local.merchant,
        transaction: local.transaction,
        items: local.items,
        financials: local.financials,
        survey: {
          url: local.rawSurveyUrl,
          qrCodeUrl: qrUrl,
          accessCode: local.accessCode,
          validationNumber: local.validationNumber,
          expirationDate: local.expirationDate,
          reward: local.advertisedIncentive,
        },
        warnings: local.warnings,
      };
      source = 'ocr';
    }

    const { receipt, duplicateOf } = normalizeAndValidateReceipt({
      imageHash: String(imageHash || `hash_${Date.now()}`),
      encryptedImageId,
      rawOcrText: ocrText || '',
      qrRawText: qrUrl,
      extracted: extractedPayload,
      source,
      isTestFixture: Boolean(isTestFixture),
    });

    if (geminiWarning) {
      receipt.warnings = [geminiWarning, ...receipt.warnings];
    }

    res.json({
      receipt,
      duplicateOfId: duplicateOf?.id || null,
      extractionSource: source,
    });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'EXTRACTION_FAILED',
        message: err instanceof Error ? err.message : 'Receipt extraction failed.',
        recoverySteps: [
          'Verify the receipt image is legible and well-lit.',
          'Switch to Local OCR Only in Privacy & Settings if offline.',
        ],
      },
    });
  }
});

receiptRoutes.post('/validate', (req, res) => {
  try {
    const candidate = req.body as ReceiptRecord;
    if (!candidate || !candidate.financials) {
      res.status(400).json({
        error: {
          code: 'INVALID_PAYLOAD',
          message: 'Receipt payload missing financials object.',
          recoverySteps: ['Ensure receipt items and totals are included before validation.'],
        },
      });
      return;
    }
    const math = validateReceiptMath(candidate.items || [], candidate.financials);
    const existing = listReceiptsDb().filter((r) => r.id !== candidate.id);
    const duplicate = findDuplicateReceipt(
      {
        imageHash: candidate.imageHash || '',
        merchantName: candidate.merchant?.name || '',
        date: candidate.transaction?.date || '',
        total: candidate.financials.total || 0,
        receiptNumber: candidate.transaction?.receiptNumber || '',
      },
      existing
    );

    res.json({
      validationPassed: math.passed,
      warnings: math.warnings,
      computedItemsTotal: math.computedItemsTotal,
      expectedGrandTotal: math.expectedGrandTotal,
      discrepancy: math.discrepancy,
      duplicateOfId: duplicate?.id || null,
    });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'VALIDATION_ERROR',
        message: err instanceof Error ? err.message : 'Validation failed.',
        recoverySteps: ['Check numeric values on line items and totals.'],
      },
    });
  }
});

receiptRoutes.post('/', (req, res) => {
  try {
    const payload = req.body as ReceiptRecord;
    if (!payload || !payload.id || !payload.merchant) {
      res.status(400).json({
        error: {
          code: 'INVALID_RECEIPT',
          message: 'Receipt ID and merchant details are required.',
          recoverySteps: ['Review extracted receipt fields before saving.'],
        },
      });
      return;
    }
    const saved = saveReceiptDb({
      ...payload,
      updatedAt: new Date().toISOString(),
    });
    logActivity(
      'scanner',
      'Receipt saved locally',
      `Saved ${saved.merchant.name || 'Merchant'} (${saved.financials.currency} ${saved.financials.total.toFixed(2)})`,
      'ok'
    );
    res.status(201).json({ receipt: saved });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'SAVE_FAILED',
        message: err instanceof Error ? err.message : 'Failed to save receipt.',
        recoverySteps: ['Check local storage permissions and retry.'],
      },
    });
  }
});

receiptRoutes.get('/:id', (req, res) => {
  const receipt = getReceiptByIdDb(req.params.id);
  if (!receipt) {
    res.status(404).json({
      error: {
        code: 'RECEIPT_NOT_FOUND',
        message: `Receipt "${req.params.id}" was not found in your local vault.`,
        recoverySteps: ['Return to My Receipts to view available records.'],
      },
    });
    return;
  }
  res.json({ receipt });
});

receiptRoutes.put('/:id', (req, res) => {
  try {
    const existing = getReceiptByIdDb(req.params.id);
    if (!existing) {
      res.status(404).json({
        error: {
          code: 'RECEIPT_NOT_FOUND',
          message: 'Cannot update a receipt that does not exist.',
          recoverySteps: ['Refresh My Receipts and try again.'],
        },
      });
      return;
    }
    const payload = req.body as ReceiptRecord;
    const saved = saveReceiptDb({
      ...payload,
      id: req.params.id,
      updatedAt: new Date().toISOString(),
    });
    logActivity('scanner', 'Receipt updated', `Updated receipt ${saved.merchant.name}`, 'ok');
    res.json({ receipt: saved });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'UPDATE_FAILED',
        message: err instanceof Error ? err.message : 'Failed to update receipt.',
        recoverySteps: ['Check edited fields and retry.'],
      },
    });
  }
});

receiptRoutes.delete('/:id', (req, res) => {
  const deleted = deleteReceiptDb(req.params.id);
  if (!deleted) {
    res.status(404).json({
      error: {
        code: 'RECEIPT_NOT_FOUND',
        message: 'Receipt not found.',
        recoverySteps: ['Refresh My Receipts list.'],
      },
    });
    return;
  }
  logActivity('vault', 'Receipt deleted', `Permanently removed receipt ${req.params.id}`, 'ok');
  res.json({ deleted: true, id: req.params.id });
});
