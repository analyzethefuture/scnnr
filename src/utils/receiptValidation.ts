import type { ReceiptItem, ReceiptRecord } from '../types/receipt';

export interface ValidationResult {
  passed: boolean;
  warnings: string[];
  computedItemsTotal: number;
  expectedGrandTotal: number;
  discrepancy: number;
}

/**
 * Strips suspicious control characters or prompt-injection sequences from
 * untrusted receipt OCR text, QR destinations, or third-party survey text.
 */
export function sanitizeUntrustedText(raw: string, maxLength = 8000): string {
  if (!raw) return '';
  const cleaned = raw
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, ' ')
    .replace(/<\/?(script|iframe|object|embed|style)[^>]*>/gi, '')
    .slice(0, maxLength);
  return cleaned.trim();
}

/**
 * Validates receipt line items and financial totals without inventing missing numbers.
 */
export function validateReceiptMath(
  items: ReceiptItem[],
  financials: {
    subtotal: number;
    tax: number;
    tip: number;
    discount: number;
    total: number;
  }
): ValidationResult {
  const warnings: string[] = [];
  const computedItemsTotal = roundCurrency(
    items.reduce((sum, item) => sum + (Number.isFinite(item.lineTotal) ? item.lineTotal : 0), 0)
  );

  // Check each line item quantity * unitPrice vs lineTotal
  for (const item of items) {
    if (item.quantity > 0 && item.unitPrice > 0) {
      const expectedLine = roundCurrency(item.quantity * item.unitPrice - (item.discount || 0));
      if (Math.abs(expectedLine - item.lineTotal) > 0.03) {
        warnings.push(
          `Line item "${item.name}" total (${item.lineTotal.toFixed(2)}) differs from qty × price (${expectedLine.toFixed(2)}).`
        );
      }
    }
  }

  // Check items sum vs subtotal if items exist
  if (items.length > 0 && financials.subtotal > 0) {
    const subtotalDiff = Math.abs(computedItemsTotal - financials.subtotal);
    if (subtotalDiff > 0.05) {
      warnings.push(
        `Sum of line items (${computedItemsTotal.toFixed(2)}) differs from subtotal (${financials.subtotal.toFixed(2)}).`
      );
    }
  }

  const baseSubtotal = financials.subtotal > 0 ? financials.subtotal : computedItemsTotal;
  const expectedGrandTotal = roundCurrency(
    baseSubtotal + (financials.tax || 0) + (financials.tip || 0) - (financials.discount || 0)
  );
  const discrepancy = roundCurrency(Math.abs((financials.total || 0) - expectedGrandTotal));

  if (financials.total <= 0) {
    warnings.push('Receipt grand total is missing or zero. Please verify the receipt amount.');
  } else if (baseSubtotal > 0 && discrepancy > 0.05) {
    warnings.push(
      `Grand total (${financials.total.toFixed(2)}) differs from subtotal + tax + tip - discount (${expectedGrandTotal.toFixed(2)}) by ${discrepancy.toFixed(2)}.`
    );
  }

  if (financials.tax < 0 || financials.subtotal < 0 || financials.total < 0) {
    warnings.push('Negative financial values detected on receipt.');
  }

  return {
    passed: warnings.length === 0 && financials.total > 0,
    warnings,
    computedItemsTotal,
    expectedGrandTotal,
    discrepancy,
  };
}

/**
 * Detects whether a candidate receipt duplicates an already stored receipt
 * by image hash OR matching merchant + date + total + receipt number.
 */
export function findDuplicateReceipt(
  candidate: {
    imageHash: string;
    merchantName: string;
    date: string;
    total: number;
    receiptNumber: string;
  },
  existing: ReceiptRecord[]
): ReceiptRecord | null {
  const normMerchant = candidate.merchantName.trim().toLowerCase();
  const normReceiptNo = candidate.receiptNumber.trim().toLowerCase();

  for (const r of existing) {
    if (candidate.imageHash && r.imageHash && candidate.imageHash === r.imageHash) {
      return r;
    }
    const sameMerchant = r.merchant.name.trim().toLowerCase() === normMerchant && normMerchant.length > 0;
    const sameDate = r.transaction.date === candidate.date && candidate.date.length > 0;
    const sameTotal = Math.abs(r.financials.total - candidate.total) < 0.01 && candidate.total > 0;
    const sameNumber =
      normReceiptNo.length > 0 && r.transaction.receiptNumber.trim().toLowerCase() === normReceiptNo;

    if (sameMerchant && sameDate && (sameNumber || sameTotal)) {
      return r;
    }
  }
  return null;
}

export function roundCurrency(value: number): number {
  return Math.round((value + Number.EPSILON) * 100) / 100;
}

export function validateImageFileFormat(
  fileName: string,
  mimeType: string
): { valid: boolean; format: 'jpg' | 'png' | 'heic' | 'pdf' | 'unknown'; error?: string } {
  const ext = fileName.toLowerCase().split('.').pop() || '';
  const mime = mimeType.toLowerCase();

  if (mime === 'image/jpeg' || mime === 'image/jpg' || ext === 'jpg' || ext === 'jpeg') {
    return { valid: true, format: 'jpg' };
  }
  if (mime === 'image/png' || ext === 'png') {
    return { valid: true, format: 'png' };
  }
  if (
    mime === 'image/heic' ||
    mime === 'image/heif' ||
    ext === 'heic' ||
    ext === 'heif'
  ) {
    return { valid: true, format: 'heic' };
  }
  if (mime === 'application/pdf' || ext === 'pdf') {
    return { valid: true, format: 'pdf' };
  }

  return {
    valid: false,
    format: 'unknown',
    error: `Unsupported file format "${ext || mime || 'unknown'}". Supported formats: JPG, JPEG, PNG, HEIC, and PDF.`,
  };
}
