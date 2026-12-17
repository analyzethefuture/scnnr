import type { ReceiptRecord, SurveyQuestion, SurveySession } from '../types/receipt';

export interface AnswerValidationResult {
  valid: boolean;
  missingRequiredQuestionIds: string[];
  errors: string[];
}

/**
 * Populates ONLY Category 1 (Transaction Facts) from verified receipt data.
 * Never fabricates Category 2 (Customer Experience) ratings or Category 3 comments.
 */
export function applyVerifiedTransactionFacts(
  questions: SurveyQuestion[],
  receipt: ReceiptRecord
): SurveyQuestion[] {
  return questions.map((q) => {
    if (q.category !== 'transaction_fact') {
      return q;
    }

    const lower = q.prompt.toLowerCase();
    let autoFilledValue: string | number | boolean | undefined;
    let autoFillReason: string | undefined;

    if (lower.includes('date') && receipt.transaction.date) {
      autoFilledValue = receipt.transaction.date;
      autoFillReason = 'Verified receipt transaction date';
    } else if (lower.includes('time') && receipt.transaction.time) {
      autoFilledValue = receipt.transaction.time;
      autoFillReason = 'Verified receipt timestamp';
    } else if (
      (lower.includes('total') || lower.includes('amount paid') || lower.includes('spent') || q.type === 'number') &&
      receipt.financials.total > 0
    ) {
      autoFilledValue = receipt.financials.total.toFixed(2);
      autoFillReason = 'Verified receipt total';
    } else if (
      (lower.includes('receipt') || lower.includes('order') || lower.includes('access code')) &&
      (receipt.survey?.accessCode || receipt.transaction.receiptNumber)
    ) {
      autoFilledValue =
        lower.includes('access code') && receipt.survey?.accessCode
          ? receipt.survey.accessCode
          : receipt.transaction.receiptNumber || receipt.survey?.accessCode || undefined;
      autoFillReason = 'Verified receipt identifier';
    } else if (lower.includes('store') && receipt.merchant.storeNumber) {
      autoFilledValue = receipt.merchant.storeNumber;
      autoFillReason = 'Verified store number from receipt';
    } else if (lower.includes('payment') && receipt.transaction.paymentMethod) {
      autoFilledValue = receipt.transaction.paymentMethod;
      autoFillReason = 'Verified payment method on receipt';
    } else if (lower.includes('visit') && lower.includes('order type')) {
      autoFilledValue = receipt.merchant.category;
      autoFillReason = 'Derived from verified merchant category';
    }

    const existingInvalidForNumber =
      q.type === 'number' && q.userAnswer !== undefined && Number.isNaN(Number(q.userAnswer));

    return {
      ...q,
      autoFilledValue,
      autoFillReason,
      userAnswer:
        q.userAnswer !== undefined && q.userAnswer !== '' && !existingInvalidForNumber
          ? q.userAnswer
          : autoFilledValue,
    };
  });
}

/**
 * Validates that every required question (including Category 2 user experience)
 * has a genuine user-provided or verified factual answer before authorization.
 */
export function validateSurveyAnswers(questions: SurveyQuestion[]): AnswerValidationResult {
  const missingRequiredQuestionIds: string[] = [];
  const errors: string[] = [];

  const answerMap = new Map<string, string | number | boolean | undefined>();
  for (const q of questions) {
    answerMap.set(q.id, q.userAnswer ?? q.autoFilledValue);
  }

  for (const q of questions) {
    // Check branching dependency
    if (q.dependsOn) {
      const parentVal = answerMap.get(q.dependsOn.questionId);
      if (String(parentVal ?? '') !== q.dependsOn.equals) {
        continue;
      }
    }

    const effectiveAnswer = q.userAnswer ?? q.autoFilledValue;

    if (q.category === 'customer_experience' && q.autoFilledValue !== undefined && q.userAnswer === undefined) {
      errors.push(`Question "${q.prompt}" requires explicit customer feedback and cannot be auto-fabricated.`);
    }

    if (q.required) {
      const isEmpty =
        effectiveAnswer === undefined ||
        effectiveAnswer === null ||
        (typeof effectiveAnswer === 'string' && effectiveAnswer.trim().length === 0);
      if (isEmpty) {
        missingRequiredQuestionIds.push(q.id);
        errors.push(`Missing required answer: "${q.prompt}"`);
      }
    }
  }

  return {
    valid: missingRequiredQuestionIds.length === 0 && errors.length === 0,
    missingRequiredQuestionIds,
    errors,
  };
}

/**
 * Verifies all pre-submission safety checks before calling the submit endpoint.
 */
export function canAuthorizeSurveySubmission(session: SurveySession): {
  allowed: boolean;
  reasons: string[];
} {
  const reasons: string[] = [];

  if (session.hasCaptcha || session.hasAntiBotBlock) {
    reasons.push('Survey contains a CAPTCHA or anti-bot gate. Automated submission is prohibited; use manual browser handoff.');
  }

  if (session.status === 'submitted_verified') {
    reasons.push('Survey has already been submitted and verified.');
  }

  if (session.status === 'expired') {
    reasons.push('Survey invitation has expired.');
  }

  const answerCheck = validateSurveyAnswers(session.questions);
  if (!answerCheck.valid) {
    reasons.push(...answerCheck.errors);
  }

  return {
    allowed: reasons.length === 0,
    reasons,
  };
}
