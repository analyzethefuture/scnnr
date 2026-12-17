import { BrowserQRCodeReader } from '@zxing/browser';
import { loadImageElement } from './ocrService';
import { evaluateSurveyUrlTrust } from '../utils/surveyDiscovery';

export interface QrDecodeResult {
  found: boolean;
  rawText: string | null;
  isSafeUrl: boolean;
  warnings: string[];
}

/**
 * Decodes a QR code directly from a receipt image Data URL using ZXing.
 */
export async function decodeQrFromImage(imageDataUrl: string): Promise<QrDecodeResult> {
  try {
    const img = await loadImageElement(imageDataUrl);
    const canvas = document.createElement('canvas');
    canvas.width = img.width;
    canvas.height = img.height;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { found: false, rawText: null, isSafeUrl: false, warnings: [] };
    }
    ctx.drawImage(img, 0, 0);

    const reader = new BrowserQRCodeReader();
    const result = reader.decodeFromCanvas(canvas);
    const rawText = result.getText()?.trim() || null;

    if (!rawText) {
      return { found: false, rawText: null, isSafeUrl: false, warnings: [] };
    }

    const isUrl = /^[a-z]+:\/\//i.test(rawText);
    if (isUrl) {
      const trust = evaluateSurveyUrlTrust(rawText);
      return {
        found: true,
        rawText,
        isSafeUrl: trust.safeToOpen,
        warnings: trust.warnings,
      };
    }

    return {
      found: true,
      rawText,
      isSafeUrl: false,
      warnings: [],
    };
  } catch {
    // ZXing throws NotFoundException when no QR code is present in the image
    return {
      found: false,
      rawText: null,
      isSafeUrl: false,
      warnings: [],
    };
  }
}
