import type {
  ProviderRegistryEntry,
  RewardRecord,
  SurveyInvitation,
  SurveyQuestion,
  SurveySession,
} from '../types/receipt';

export async function discoverSurvey(payload: {
  receiptId?: string;
  url?: string;
  qrCodeUrl?: string;
  accessCode?: string;
  expirationDate?: string;
  advertisedIncentive?: string;
}): Promise<{ survey: SurveyInvitation }> {
  const res = await fetch('/api/surveys/discover', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Survey discovery failed.');
  return data;
}

export async function prepareSurveySession(
  surveyId: string
): Promise<{ survey: SurveyInvitation; session: SurveySession }> {
  const res = await fetch(`/api/surveys/${surveyId}/prepare`, { method: 'POST' });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Could not prepare survey.');
  return data;
}

export async function authorizeSurveySubmission(
  surveyId: string,
  payload: {
    questions: SurveyQuestion[];
    userFeedbackNotes: string;
    explicitApproval: boolean;
  }
): Promise<{ survey: SurveyInvitation; session: SurveySession }> {
  const res = await fetch(`/api/surveys/${surveyId}/authorize`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Authorization rejected.');
  return data;
}

export async function submitAuthorizedSurvey(
  surveyId: string,
  idempotencyKey: string
): Promise<{ survey: SurveyInvitation; session: SurveySession; reward?: RewardRecord }> {
  const res = await fetch(`/api/surveys/${surveyId}/submit`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      'Idempotency-Key': idempotencyKey,
    },
    body: JSON.stringify({ idempotencyKey }),
  });
  const data = await res.json();
  if (!res.ok) throw new Error(data?.error?.message || 'Survey submission failed.');
  return data;
}

export async function fetchCompanionStatus(): Promise<{
  providers: ProviderRegistryEntry[];
  companion: {
    chromiumAvailable: boolean;
    executablePath: string | null;
    mode: string;
  };
}> {
  const res = await fetch('/api/surveys/providers');
  if (!res.ok) throw new Error('Failed to load provider registry.');
  return res.json();
}
