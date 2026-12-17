import type { PrivacyPreferences, SurveyInvitation, SurveySession } from '../types/receipt';
import { canAuthorizeSurveySubmission } from '../utils/surveyAnswering';

export interface PermissionCheckResult {
  canAutoFillFacts: boolean;
  canSubmit: boolean;
  requiresExplicitUserApproval: boolean;
  blockingReasons: string[];
}

export function evaluateSurveyPermissions(
  survey: SurveyInvitation,
  session: SurveySession | null,
  prefs: PrivacyPreferences
): PermissionCheckResult {
  const blockingReasons: string[] = [];

  if (!prefs.browserAutomationEnabled) {
    blockingReasons.push('Browser automation is disabled in Privacy & Settings.');
  }
  if (survey.status === 'expired') {
    blockingReasons.push('Survey invitation is expired.');
  }
  if (survey.status === 'blocked_captcha' || session?.hasCaptcha) {
    blockingReasons.push('Survey requires CAPTCHA verification. Manual browser handoff required.');
  }
  if (!survey.isSimulatedSandbox && survey.capability !== 'desktop_companion') {
    blockingReasons.push('Unknown or external provider requires manual browser handoff.');
  }

  let canSubmit = false;
  if (session && blockingReasons.length === 0) {
    const answerCheck = canAuthorizeSurveySubmission(session);
    if (!answerCheck.allowed) {
      blockingReasons.push(...answerCheck.reasons);
    } else if (!session.authorizationGranted) {
      blockingReasons.push('Explicit submission authorization has not been granted yet.');
    } else {
      canSubmit = true;
    }
  }

  return {
    canAutoFillFacts: survey.status !== 'expired',
    canSubmit,
    requiresExplicitUserApproval: prefs.requireExplicitSubmissionApproval,
    blockingReasons,
  };
}
