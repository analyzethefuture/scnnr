import type { ReceiptRecord, SurveyQuestion } from '../types/receipt';
import { applyVerifiedTransactionFacts, validateSurveyAnswers } from '../utils/surveyAnswering';

export function buildNavigatorQuestions(
  rawQuestions: SurveyQuestion[],
  receipt: ReceiptRecord | null
): SurveyQuestion[] {
  if (!receipt) return rawQuestions;
  return applyVerifiedTransactionFacts(rawQuestions, receipt);
}

export function checkNavigatorReadiness(questions: SurveyQuestion[]) {
  return validateSurveyAnswers(questions);
}
