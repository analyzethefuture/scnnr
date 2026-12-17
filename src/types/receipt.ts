export type ConfidenceLevel = 'high' | 'medium' | 'low';

export type FieldSource = 'ocr' | 'qr' | 'ai' | 'manual' | 'derived';

export interface FieldProvenance {
  confidence: ConfidenceLevel;
  score: number; // 0 to 1
  source: FieldSource;
}

export interface MerchantInfo {
  name: string;
  address: string;
  phone: string;
  storeNumber: string;
  category: string;
}

export interface TransactionInfo {
  receiptNumber: string;
  date: string; // YYYY-MM-DD
  time: string; // HH:MM
  cashier: string;
  register: string;
  paymentMethod: string;
  currency: string;
}

export interface ReceiptItem {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  category: string;
  discount: number;
  source: FieldSource;
  confidence: ConfidenceLevel;
}

export interface FinancialSummary {
  subtotal: number;
  tax: number;
  tip: number;
  discount: number;
  total: number;
  currency: string;
}

export type SurveyProviderCapability =
  | 'desktop_companion'
  | 'browser_handoff'
  | 'manual_only';

export type SurveyStatus =
  | 'discovered'
  | 'ready'
  | 'awaiting_feedback'
  | 'authorized'
  | 'submitted_verified'
  | 'handoff_required'
  | 'blocked_captcha'
  | 'expired'
  | 'failed';

export interface SurveyInvitation {
  id: string;
  receiptId: string;
  merchantName: string;
  url: string | null;
  qrCodeUrl: string | null;
  destinationDomain: string | null;
  providerId: string | null;
  providerName: string;
  accessCode: string | null;
  validationNumber: string | null;
  expirationDate: string | null;
  advertisedIncentive: string | null;
  isTrustworthyDomain: boolean;
  isSimulatedSandbox: boolean;
  capability: SurveyProviderCapability;
  status: SurveyStatus;
  confirmationNumber: string | null;
  rewardInstructions: string | null;
  completedAt: string | null;
  discoveredAt: string;
  source: FieldSource;
  confidence: ConfidenceLevel;
}

export interface ReceiptRecord {
  id: string;
  imageHash: string;
  encryptedImageId: string | null;
  rawOcrText: string;
  qrRawText: string | null;
  merchant: MerchantInfo;
  transaction: TransactionInfo;
  items: ReceiptItem[];
  financials: FinancialSummary;
  survey: SurveyInvitation | null;
  fieldConfidence: Record<string, FieldProvenance>;
  warnings: string[];
  validationPassed: boolean;
  isTestFixture: boolean;
  createdAt: string;
  updatedAt: string;
}

export type QuestionCategory =
  | 'transaction_fact'
  | 'customer_experience'
  | 'optional_comment';

export type QuestionInputType =
  | 'rating'
  | 'single_choice'
  | 'multi_choice'
  | 'text'
  | 'date'
  | 'number'
  | 'boolean';

export interface SurveyQuestion {
  id: string;
  prompt: string;
  type: QuestionInputType;
  category: QuestionCategory;
  required: boolean;
  options?: string[];
  autoFilledValue?: string | number | boolean;
  autoFillReason?: string;
  userAnswer?: string | number | boolean;
  dependsOn?: {
    questionId: string;
    equals: string;
  };
}

export interface SurveySession {
  surveyId: string;
  receiptId: string;
  providerName: string;
  destinationUrl: string;
  destinationDomain: string;
  isSimulatedSandbox: boolean;
  hasCaptcha: boolean;
  hasAntiBotBlock: boolean;
  questions: SurveyQuestion[];
  userFeedbackNotes: string;
  authorizationGranted: boolean;
  authorizationScope: 'single_submission' | 'none';
  authorizedAt: string | null;
  idempotencyKey: string;
  status: SurveyStatus;
  confirmationNumber: string | null;
  rewardInstructions: string | null;
  errorMessage: string | null;
}

export interface ProviderRegistryEntry {
  id: string;
  providerName: string;
  domains: string[];
  urlPatterns: string[];
  accessCodeRegex: string;
  capabilities: SurveyProviderCapability[];
  knownRestrictions: string[];
  lastVerifiedDate: string;
  isCustomAdapter?: boolean;
  isSimulated?: boolean;
}

export type RewardCategory =
  | 'gift_card'
  | 'discount'
  | 'coupon'
  | 'loyalty_points'
  | 'free_product'
  | 'sweepstakes';

export type RewardStatus =
  | 'advertised'
  | 'completion_confirmed'
  | 'issued'
  | 'redeemed'
  | 'expired';

export interface RewardRecord {
  id: string;
  receiptId: string;
  surveyId: string | null;
  providerName: string;
  category: RewardCategory;
  description: string;
  advertisedValue: number | null;
  currency: string;
  rewardCode: string | null;
  confirmationReference: string | null;
  status: RewardStatus;
  earnedDate: string | null;
  expirationDate: string | null;
  redemptionInstructions: string | null;
  redeemedAt: string | null;
  createdAt: string;
}

export interface PrivacyPreferences {
  geminiEnabled: boolean;
  localOcrOnly: boolean;
  browserAutomationEnabled: boolean;
  requireExplicitSubmissionApproval: boolean;
  requestDelayMs: number;
  darkMode: boolean;
  defaultCurrency: string;
  encryptLocalImages: boolean;
}

export interface ActivityLogEntry {
  id: string;
  timestamp: string;
  category: 'scanner' | 'ai' | 'survey' | 'reward' | 'vault' | 'error';
  action: string;
  detail: string;
  status: 'ok' | 'warning' | 'error';
}

export interface AnalyticsSummary {
  totalReceipts: number;
  totalSpent: number;
  totalTax: number;
  totalDiscounts: number;
  averageTransactionValue: number;
  averageBasketSize: number;
  surveysAvailable: number;
  surveysCompleted: number;
  rewardsEarnedCount: number;
  rewardsAwaitingRedemption: number;
  confirmedRewardValue: number;
  advertisedPotentialValue: number;
  dailySpend: Array<{ date: string; amount: number; count: number }>;
  weeklySpend: Array<{ week: string; amount: number; count: number }>;
  monthlySpend: Array<{ month: string; amount: number; count: number }>;
  yearlySpend: Array<{ year: string; amount: number; count: number }>;
  spendingByMerchant: Array<{
    merchant: string;
    total: number;
    visits: number;
    averageBasket: number;
  }>;
  spendingByCategory: Array<{ category: string; total: number; itemCount: number }>;
  topProducts: Array<{
    name: string;
    totalQuantity: number;
    totalSpent: number;
    averagePrice: number;
    minPrice: number;
    maxPrice: number;
    merchants: string[];
    priceHistory: Array<{ date: string; price: number; merchant: string }>;
  }>;
  duplicatePurchases: Array<{
    productName: string;
    occurrences: number;
    dates: string[];
  }>;
  merchantPriceComparisons: Array<{
    productName: string;
    offers: Array<{ merchant: string; averagePrice: number; lastDate: string }>;
    spread: number;
  }>;
  expiringRewards: RewardRecord[];
  insufficientDataForInsights: boolean;
  observedVsEstimatedNote: string;
}

export interface ApiErrorResponse {
  error: {
    code: string;
    message: string;
    recoverySteps: string[];
  };
}
