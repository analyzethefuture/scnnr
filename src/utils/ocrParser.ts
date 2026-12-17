import type {
  ConfidenceLevel,
  FieldProvenance,
  FinancialSummary,
  MerchantInfo,
  ReceiptItem,
  TransactionInfo,
} from '../types/receipt';
import { roundCurrency, sanitizeUntrustedText } from './receiptValidation';

export interface LocalOcrParseResult {
  merchant: MerchantInfo;
  transaction: TransactionInfo;
  items: ReceiptItem[];
  financials: FinancialSummary;
  fieldConfidence: Record<string, FieldProvenance>;
  rawSurveyUrl: string | null;
  accessCode: string | null;
  validationNumber: string | null;
  advertisedIncentive: string | null;
  expirationDate: string | null;
  warnings: string[];
}

function makeProvenance(
  score: number,
  source: FieldProvenance['source'] = 'ocr'
): FieldProvenance {
  const confidence: ConfidenceLevel =
    score >= 0.8 ? 'high' : score >= 0.5 ? 'medium' : 'low';
  return { confidence, score, source };
}

function inferMerchantCategory(text: string): string {
  const lower = text.toLowerCase();
  if (/(grocery|market|supermarket|produce|organic|bakery|milk|eggs)/.test(lower)) {
    return 'Grocery';
  }
  if (/(cafe|coffee|bistro|grill|restaurant|diner|latte|burger|pizza)/.test(lower)) {
    return 'Restaurant & Cafe';
  }
  if (/(fuel|gas|unleaded|diesel|pump|gallon|litre|station|petrol)/.test(lower)) {
    return 'Gas & Fuel';
  }
  if (/(pharmacy|drug|rx|clinic)/.test(lower)) {
    return 'Pharmacy';
  }
  return 'General Retail';
}

function inferItemCategory(name: string): string {
  const lower = name.toLowerCase();
  if (/(milk|bread|apple|banana|cheese|egg|yogurt|produce|oat|rice|chicken|coffee|tea)/.test(lower)) {
    return 'Groceries';
  }
  if (/(burger|fries|salad|sandwich|latte|espresso|meal|pizza|soup)/.test(lower)) {
    return 'Dining';
  }
  if (/(fuel|unleaded|gasoline|diesel|car wash)/.test(lower)) {
    return 'Fuel & Auto';
  }
  if (/(soap|paper|towel|detergent|cleaner|battery)/.test(lower)) {
    return 'Household';
  }
  return 'Merchandise';
}

/**
 * Deterministic local OCR text parser. Extracts only text actually present
 * in OCR output without inventing missing fields.
 */
export function parseReceiptOcrText(rawText: string, defaultCurrency = 'USD'): LocalOcrParseResult {
  const cleaned = sanitizeUntrustedText(rawText, 16000);
  const lines = cleaned
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const warnings: string[] = [];
  if (lines.length < 3) {
    warnings.push('OCR text is very short or unreadable. Manual review recommended.');
  }

  // Merchant name: first non-numeric, meaningful line
  const merchantLine =
    lines.find(
      (l) =>
        l.length >= 3 &&
        !/^\d+[\/\-]\d+/.test(l) &&
        !/^(receipt|invoice|welcome|thank)/i.test(l)
    ) || '';

  const phoneMatch = cleaned.match(/(\+?\d[\d\s\-().]{8,16}\d)/);
  const storeMatch = cleaned.match(
    /\b(?:store|str|loc|location)\s*(?:(?:#|:)\s*([A-Z0-9-]{1,12})|\s+([A-Z0-9-]*\d[A-Z0-9-]*))\b/i
  );
  const addressLine =
    lines.find(
      (l, idx) =>
        idx > 0 &&
        idx < 6 &&
        /\d+\s+[A-Za-z].*(st|ave|rd|blvd|ln|dr|way|street|avenue|road)/i.test(l)
    ) || '';

  // Date & Time
  const isoDateMatch = cleaned.match(/\b(20\d{2}[-/]\d{2}[-/]\d{2})\b/);
  const usDateMatch = cleaned.match(/\b(\d{1,2}[/-]\d{1,2}[/-]20\d{2})\b/);
  let normalizedDate = '';
  if (isoDateMatch) {
    normalizedDate = isoDateMatch[1].replace(/\//g, '-');
  } else if (usDateMatch) {
    const parts = usDateMatch[1].split(/[/-]/);
    if (parts.length === 3) {
      const [m, d, y] = parts;
      normalizedDate = `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
  }

  const timeMatch = cleaned.match(/\b(\d{1,2}:\d{2}(?::\d{2})?\s*(?:AM|PM)?)\b/i);
  const receiptNoMatch = cleaned.match(
    /(?:receipt|rcpt|trans|txn|order|invoice|inv)\s*(?:#|no\.?|id)?\s*:?\s*([A-Z0-9-]{4,24})/i
  );
  const cashierMatch = cleaned.match(/(?:cashier|server|clerk|assoc)\s*:?\s*([A-Za-z0-9 ._#-]{2,24})/i);
  const registerMatch = cleaned.match(/(?:register|reg|pos|term|lane)\s*#?\s*:?\s*([A-Z0-9-]{1,12})/i);
  const paymentMatch = cleaned.match(
    /\b(VISA|MASTERCARD|AMEX|DEBIT|CREDIT|CASH|APPLE PAY|GOOGLE PAY|INTERAC)(?:\s*\*+\d{4})?\b/i
  );

  // Currency detection
  let currency = defaultCurrency;
  if (/\bCAD\b|\bHST\b|\bGST\b|\bPST\b/i.test(cleaned)) currency = 'CAD';
  else if (/\bEUR\b|€/i.test(cleaned)) currency = 'EUR';
  else if (/\bGBP\b|£/i.test(cleaned)) currency = 'GBP';
  else if (/\bUSD\b|\$/i.test(cleaned)) currency = defaultCurrency;

  // Financials
  let subtotal = 0;
  let tax = 0;
  let tip = 0;
  let discount = 0;
  let total = 0;

  const items: ReceiptItem[] = [];
  const skipItemRegex =
    /^(subtotal|sub\s*total|tax|hst|gst|pst|vat|tip|gratuity|discount|savings|total|balance|change|cash|visa|mastercard|debit|credit|amount\s*due|items?\s*sold)/i;

  for (let i = 0; i < lines.length; i++) {
    const line = lines[i];

    const subM = line.match(/^(?:sub\s*total|subtotal)\s*:?\s*\$?(-?\d+\.\d{2})/i);
    if (subM) {
      subtotal = parseFloat(subM[1]);
      continue;
    }

    const taxM = line.match(/^(?:tax|sales\s*tax|hst|gst|pst|vat)(?:\s*\([^)]*\))?\s*:?\s*\$?(-?\d+\.\d{2})/i);
    if (taxM) {
      tax = roundCurrency(tax + parseFloat(taxM[1]));
      continue;
    }

    const tipM = line.match(/^(?:tip|gratuity)\s*:?\s*\$?(-?\d+\.\d{2})/i);
    if (tipM) {
      tip = parseFloat(tipM[1]);
      continue;
    }

    const discM = line.match(/^(?:discount|savings|coupon|promo)\s*:?\s*-?\$?(\d+\.\d{2})/i);
    if (discM) {
      discount = roundCurrency(discount + parseFloat(discM[1]));
      continue;
    }

    const totalM = line.match(/^(?:grand\s*total|total\s*paid|total|amount\s*paid|balance\s*due)\s*:?\s*\$?(\d+\.\d{2})/i);
    if (totalM) {
      total = parseFloat(totalM[1]);
      continue;
    }

    // Line items: e.g. "2 x Organic Milk 4.99  9.98" or "Organic Milk   4.99"
    const qtyPriceMatch = line.match(
      /^(\d+(?:\.\d+)?)\s*(?:x|@)\s*(.+?)\s+\$?(\d+\.\d{2})\s+\$?(\d+\.\d{2})$/i
    );
    if (qtyPriceMatch && !skipItemRegex.test(line)) {
      const qty = parseFloat(qtyPriceMatch[1]);
      const name = qtyPriceMatch[2].trim();
      const unitPrice = parseFloat(qtyPriceMatch[3]);
      const lineTotal = parseFloat(qtyPriceMatch[4]);
      items.push({
        id: `item_${i + 1}`,
        name,
        quantity: qty,
        unitPrice,
        lineTotal,
        category: inferItemCategory(name),
        discount: 0,
        source: 'ocr',
        confidence: 'medium',
      });
      continue;
    }

    const simpleItemMatch = line.match(/^([A-Za-z0-9][A-Za-z0-9\s'&.,/\-()]{1,48}?)\s+\$?(\d+\.\d{2})\s*[A-Z]?$/);
    if (simpleItemMatch && !skipItemRegex.test(simpleItemMatch[1])) {
      const name = simpleItemMatch[1].trim();
      const lineTotal = parseFloat(simpleItemMatch[2]);
      if (name.length >= 2 && !/^\d+$/.test(name)) {
        // Optional leading qty like "2 Organic Apples 5.98"
        const leadQty = name.match(/^(\d+)\s+(.+)$/);
        const quantity = leadQty ? parseInt(leadQty[1], 10) : 1;
        const cleanName = leadQty ? leadQty[2].trim() : name;
        const unitPrice = roundCurrency(lineTotal / Math.max(quantity, 1));
        items.push({
          id: `item_${i + 1}`,
          name: cleanName,
          quantity,
          unitPrice,
          lineTotal,
          category: inferItemCategory(cleanName),
          discount: 0,
          source: 'ocr',
          confidence: 'medium',
        });
      }
    }
  }

  if (subtotal === 0 && items.length > 0) {
    subtotal = roundCurrency(items.reduce((acc, it) => acc + it.lineTotal, 0));
  }

  // Survey extraction from text
  const urlMatch = cleaned.match(/https?:\/\/[^\s"'<>]+/i);
  const accessCodeMatch = cleaned.match(
    /(?:survey\s*code|access\s*code|code|pin)\s*:?\s*([A-Z0-9]{3,}(?:-[A-Z0-9]{3,}){1,4}|[A-Z0-9]{8,20})/i
  );
  const validationMatch = cleaned.match(
    /(?:validation\s*(?:code|number)|ref)\s*:?\s*([A-Z0-9-]{4,20})/i
  );
  const incentiveMatch = cleaned.match(
    /(?:win|get|receive|earn|save|free|enter to win)\s+([^\n.]{5,80})/i
  );
  const expMatch = cleaned.match(
    /(?:expires?|valid\s*(?:until|thru|through))\s*:?\s*(\d{4}-\d{2}-\d{2}|\d{1,2}[/-]\d{1,2}[/-]20\d{2}|\d+\s*days?)/i
  );

  const fieldConfidence: Record<string, FieldProvenance> = {
    'merchant.name': makeProvenance(merchantLine ? 0.78 : 0.1),
    'merchant.address': makeProvenance(addressLine ? 0.72 : 0.1),
    'transaction.date': makeProvenance(normalizedDate ? 0.85 : 0.1),
    'transaction.receiptNumber': makeProvenance(receiptNoMatch ? 0.8 : 0.1),
    'financials.subtotal': makeProvenance(subtotal > 0 ? 0.82 : 0.1),
    'financials.tax': makeProvenance(tax > 0 ? 0.82 : 0.4),
    'financials.total': makeProvenance(total > 0 ? 0.88 : 0.1),
    'survey.url': makeProvenance(urlMatch ? 0.85 : 0.0),
    'survey.accessCode': makeProvenance(accessCodeMatch ? 0.8 : 0.0),
  };

  return {
    merchant: {
      name: merchantLine,
      address: addressLine,
      phone: phoneMatch ? phoneMatch[1].trim() : '',
      storeNumber: storeMatch ? (storeMatch[1] || storeMatch[2] || '').trim() : '',
      category: inferMerchantCategory(cleaned),
    },
    transaction: {
      receiptNumber: receiptNoMatch ? receiptNoMatch[1].trim() : '',
      date: normalizedDate,
      time: timeMatch ? timeMatch[1].trim() : '',
      cashier: cashierMatch ? cashierMatch[1].trim() : '',
      register: registerMatch ? registerMatch[1].trim() : '',
      paymentMethod: paymentMatch ? paymentMatch[0].trim() : '',
      currency,
    },
    items,
    financials: {
      subtotal,
      tax,
      tip,
      discount,
      total,
      currency,
    },
    fieldConfidence,
    rawSurveyUrl: urlMatch ? urlMatch[0].replace(/[.,;)]+$/, '') : null,
    accessCode: accessCodeMatch ? accessCodeMatch[1].trim() : null,
    validationNumber: validationMatch ? validationMatch[1].trim() : null,
    advertisedIncentive: incentiveMatch ? incentiveMatch[0].trim() : null,
    expirationDate: expMatch ? expMatch[1].trim() : null,
    warnings,
  };
}
