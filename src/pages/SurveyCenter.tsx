import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ClipboardCopy,
  ExternalLink,
  Globe,
  Loader2,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import type {
  PrivacyPreferences,
  ProviderRegistryEntry,
  SurveyInvitation,
  SurveyQuestion,
  SurveySession,
} from '../types/receipt';
import {
  authorizeSurveySubmission,
  discoverSurvey,
  prepareSurveySession,
  submitAuthorizedSurvey,
} from '../services/surveyService';
import { prepareManualBrowserHandoff } from '../automation/browserAutomation';
import { localVaultDb } from '../database/database';
import { StatusText } from '../components/common/StatusText';

interface SurveyCenterProps {
  surveys: SurveyInvitation[];
  providers: ProviderRegistryEntry[];
  preferences: PrivacyPreferences;
  selectedSurveyId: string | null;
  onSelectSurvey: (id: string | null) => void;
  onRefresh: () => Promise<void>;
}

export const SurveyCenter: React.FC<SurveyCenterProps> = ({
  surveys,
  providers,
  preferences,
  selectedSurveyId,
  onSelectSurvey,
  onRefresh,
}) => {
  const [activeTab, setActiveTab] = useState<'invitations' | 'registry'>('invitations');
  const [manualUrl, setManualUrl] = useState('');
  const [manualCode, setManualCode] = useState('');
  const [session, setSession] = useState<SurveySession | null>(null);
  const [explicitChecked, setExplicitChecked] = useState(false);
  const [loadingAction, setLoadingAction] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);
  const [copiedNotice, setCopiedNotice] = useState(false);

  // Custom provider adapter form
  const [newProvName, setNewProvName] = useState('');
  const [newProvDomain, setNewProvDomain] = useState('');
  const [newProvRegex, setNewProvRegex] = useState('^[A-Z0-9-]{6,20}$');

  const selectedSurvey = surveys.find((s) => s.id === selectedSurveyId) || surveys[0] || null;

  const handleDiscoverUrl = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!manualUrl.trim()) return;
    setFeedbackError(null);
    setLoadingAction(true);
    try {
      const { survey } = await discoverSurvey({
        url: manualUrl.trim(),
        accessCode: manualCode.trim() || undefined,
      });
      setSuccessMessage(
        `Evaluated destination "${survey.destinationDomain}": ${survey.providerName} (${survey.isTrustworthyDomain ? 'Verified pattern' : 'Unrecognized external site — browser handoff only'}).`
      );
      setManualUrl('');
      setManualCode('');
      await onRefresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Discovery failed.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handlePrepare = async (surveyId: string) => {
    setFeedbackError(null);
    setSuccessMessage(null);
    setExplicitChecked(false);
    setLoadingAction(true);
    onSelectSurvey(surveyId);
    try {
      const res = await prepareSurveySession(surveyId);
      setSession(res.session);
      await onRefresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Could not prepare survey.');
    } finally {
      setLoadingAction(false);
    }
  };

  const updateQuestionAnswer = (qId: string, value: string | number | boolean) => {
    if (!session) return;
    setSession({
      ...session,
      questions: session.questions.map((q) => (q.id === qId ? { ...q, userAnswer: value } : q)),
    });
  };

  const handleAuthorizeAndSubmit = async () => {
    if (!session) return;
    setFeedbackError(null);
    setSuccessMessage(null);
    setLoadingAction(true);
    try {
      const authRes = await authorizeSurveySubmission(session.surveyId, {
        questions: session.questions,
        userFeedbackNotes: session.userFeedbackNotes,
        explicitApproval: explicitChecked,
      });
      setSession(authRes.session);

      const submitRes = await submitAuthorizedSurvey(
        session.surveyId,
        authRes.session.idempotencyKey
      );
      setSession(submitRes.session);
      setSuccessMessage(
        `Survey submission verified! Confirmation ${submitRes.survey.confirmationNumber} recorded in your Rewards Wallet.`
      );
      await onRefresh();
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : 'Survey submission failed.');
    } finally {
      setLoadingAction(false);
    }
  };

  const handleAddCustomProvider = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newProvName.trim() || !newProvDomain.trim()) return;
    await localVaultDb.saveCustomProvider({
      id: `custom_${Date.now()}`,
      providerName: newProvName.trim(),
      domains: [newProvDomain.trim().toLowerCase()],
      urlPatterns: [],
      accessCodeRegex: newProvRegex.trim(),
      capabilities: ['browser_handoff'],
      knownRestrictions: ['User-configured external adapter (manual browser handoff).'],
      lastVerifiedDate: new Date().toISOString().slice(0, 10),
      isCustomAdapter: true,
    });
    setNewProvName('');
    setNewProvDomain('');
    await onRefresh();
  };

  const handoff = selectedSurvey ? prepareManualBrowserHandoff(selectedSurvey) : null;

  return (
    <div className="space-y-6">
      {/* Sub-navigation Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="inline-flex items-center gap-1 rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
          <button
            type="button"
            onClick={() => setActiveTab('invitations')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              activeTab === 'invitations'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Survey Invitations ({surveys.length})
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('registry')}
            className={`rounded-md px-3.5 py-1.5 text-xs font-medium whitespace-nowrap ${
              activeTab === 'registry'
                ? 'bg-white text-slate-900 shadow-sm dark:bg-slate-900 dark:text-slate-100'
                : 'text-slate-600 dark:text-slate-300'
            }`}
          >
            Provider Registry ({providers.length})
          </button>
        </div>
      </div>

      {activeTab === 'registry' ? (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-2 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Configured Survey Providers
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Provider-independent registry defining verified domains, access-code patterns,
              automation eligibility, and anti-bot restrictions.
            </p>
            <div className="mt-4 divide-y divide-slate-100 dark:divide-slate-800">
              {providers.map((p) => (
                <div key={p.id} className="py-3.5 space-y-1">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                      {p.providerName}
                    </h3>
                    <span className="font-mono text-xs text-slate-500 dark:text-slate-400">
                      Verified {p.lastVerifiedDate}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 dark:text-slate-300">
                    Domains: {p.domains.join(', ')} · Capabilities: {p.capabilities.join(', ')}
                  </p>
                  {p.knownRestrictions.length > 0 && (
                    <p className="text-xs text-slate-500 dark:text-slate-400">
                      {p.knownRestrictions[0]}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </section>

          <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
              Add Provider Adapter
            </h2>
            <form onSubmit={(e) => void handleAddCustomProvider(e)} className="mt-4 space-y-3 text-xs">
              <label className="block">
                <span className="font-medium text-slate-700 dark:text-slate-300">Provider Name</span>
                <input
                  type="text"
                  required
                  value={newProvName}
                  onChange={(e) => setNewProvName(e.target.value)}
                  placeholder="e.g. City Pharmacy Feedback"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="font-medium text-slate-700 dark:text-slate-300">Official Domain</span>
                <input
                  type="text"
                  required
                  value={newProvDomain}
                  onChange={(e) => setNewProvDomain(e.target.value)}
                  placeholder="feedback.citypharmacy.example"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="block">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Access Code Regex
                </span>
                <input
                  type="text"
                  value={newProvRegex}
                  onChange={(e) => setNewProvRegex(e.target.value)}
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-xs dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <button
                type="submit"
                className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                <Plus className="h-3.5 w-3.5" />
                Save Provider Adapter
              </button>
            </form>
          </section>
        </div>
      ) : (
        <div className="space-y-6">
          {/* Manual URL Trust Checker / Discovery */}
          <section className="rounded-xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
            <form
              onSubmit={(e) => void handleDiscoverUrl(e)}
              className="flex flex-col gap-3 sm:flex-row sm:items-end"
            >
              <label className="flex-1 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Check or Discover Survey URL
                </span>
                <input
                  type="url"
                  value={manualUrl}
                  onChange={(e) => setManualUrl(e.target.value)}
                  placeholder="https://feedback.merchant.com/survey..."
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <label className="sm:w-48 text-xs">
                <span className="font-medium text-slate-700 dark:text-slate-300">
                  Access Code (Optional)
                </span>
                <input
                  type="text"
                  value={manualCode}
                  onChange={(e) => setManualCode(e.target.value)}
                  placeholder="MSM-8492-7710"
                  className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                />
              </label>
              <button
                type="submit"
                disabled={loadingAction}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
              >
                <Globe className="h-4 w-4" />
                Validate URL
              </button>
            </form>
          </section>

          {feedbackError && (
            <div
              role="alert"
              className="rounded-lg border border-red-200 bg-red-50 p-4 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
            >
              {feedbackError}
            </div>
          )}

          {successMessage && (
            <div
              role="status"
              className="flex items-center gap-2 rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-xs text-emerald-900 dark:border-emerald-900 dark:bg-emerald-950/40 dark:text-emerald-200"
            >
              <CheckCircle2 className="h-4 w-4 shrink-0" />
              <span>{successMessage}</span>
            </div>
          )}

          <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
            {/* Left List */}
            <section className="rounded-xl border border-slate-200 bg-white p-5 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                Discovered Invitations
              </h2>
              {surveys.length === 0 ? (
                <p className="mt-4 text-xs text-slate-500 dark:text-slate-400">
                  No survey invitations discovered yet. Scan a receipt with a survey QR code or URL.
                </p>
              ) : (
                <div className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
                  {surveys.map((s) => {
                    const active = selectedSurvey?.id === s.id;
                    return (
                      <div
                        key={s.id}
                        className={`py-3.5 px-2 rounded-lg ${active ? 'bg-slate-50 dark:bg-slate-800/50' : ''}`}
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-slate-900 truncate dark:text-slate-100">
                              {s.merchantName}
                            </p>
                            <p className="text-xs text-slate-500 truncate dark:text-slate-400">
                              {s.providerName} · {s.destinationDomain || 'No domain'}
                            </p>
                          </div>
                          <StatusText
                            tone={
                              s.status === 'submitted_verified'
                                ? 'success'
                                : s.status === 'blocked_captcha' || s.status === 'expired'
                                  ? 'danger'
                                  : 'accent'
                            }
                            label={s.status.replace(/_/g, ' ')}
                          />
                        </div>
                        {s.accessCode && (
                          <p className="mt-1 font-mono text-xs text-slate-700 dark:text-slate-300">
                            Code: {s.accessCode}
                          </p>
                        )}
                        {s.advertisedIncentive && (
                          <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-400">
                            Incentive: {s.advertisedIncentive}
                          </p>
                        )}
                        <div className="mt-2.5 flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => void handlePrepare(s.id)}
                            className="rounded-md bg-teal-700 px-3 py-1.5 text-xs font-medium text-white hover:bg-teal-800"
                          >
                            {s.status === 'submitted_verified' ? 'View Confirmation' : 'Prepare Survey'}
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </section>

            {/* Right Interactive Runner / Authorization */}
            <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
              {!session || session.surveyId !== selectedSurvey?.id ? (
                <div className="space-y-4">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                    Survey Automation &amp; Handoff Workspace
                  </h2>
                  <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                    Select an invitation and click <strong>Prepare Survey</strong>. Transaction facts
                    are populated from your verified receipt. Subjective ratings and opinions always
                    require your real input and explicit submission authorization.
                  </p>
                  {selectedSurvey && (
                    <button
                      type="button"
                      onClick={() => void handlePrepare(selectedSurvey.id)}
                      className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                    >
                      Prepare {selectedSurvey.merchantName} Survey
                    </button>
                  )}
                </div>
              ) : session.status === 'submitted_verified' ? (
                <div className="space-y-4">
                  <StatusText tone="success" label="Submission Verified by Provider Response" />
                  <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
                    {session.providerName}
                  </h2>
                  <div className="rounded-lg border border-emerald-200 bg-emerald-50 p-4 text-sm dark:border-emerald-900 dark:bg-emerald-950/30">
                    <p className="text-xs text-emerald-800 dark:text-emerald-300">Confirmation Number</p>
                    <p className="mt-1 font-mono text-lg font-bold text-emerald-950 dark:text-emerald-100">
                      {session.confirmationNumber}
                    </p>
                    {session.rewardInstructions && (
                      <p className="mt-2 text-xs text-emerald-900 dark:text-emerald-200">
                        {session.rewardInstructions}
                      </p>
                    )}
                  </div>
                </div>
              ) : session.hasCaptcha || session.status === 'handoff_required' ? (
                <div className="space-y-4">
                  <div className="rounded-lg border border-amber-200 bg-amber-50 p-4 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <div className="flex items-center gap-2 font-semibold">
                      <AlertTriangle className="h-4 w-4 shrink-0" />
                      {session.hasCaptcha ? 'CAPTCHA / Anti-Bot Protection Active' : 'Manual Browser Handoff Required'}
                    </div>
                    <p className="mt-1.5">{session.errorMessage}</p>
                  </div>

                  {handoff && (
                    <div className="space-y-3 rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800">
                      <p className="font-medium text-slate-900 dark:text-slate-100">
                        Destination Domain: <span className="font-mono">{handoff.destinationDomain}</span>
                      </p>
                      <pre className="rounded bg-slate-50 p-3 font-mono text-xs text-slate-700 dark:bg-slate-950 dark:text-slate-300">
                        {handoff.copiedFactsText}
                      </pre>
                      <div className="flex flex-wrap items-center gap-3">
                        <button
                          type="button"
                          onClick={() => {
                            void navigator.clipboard?.writeText(handoff.copiedFactsText);
                            setCopiedNotice(true);
                            setTimeout(() => setCopiedNotice(false), 2000);
                          }}
                          className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 px-3 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200"
                        >
                          <ClipboardCopy className="h-3.5 w-3.5" />
                          {copiedNotice ? 'Copied Receipt Facts' : 'Copy Receipt Facts'}
                        </button>
                        <a
                          href={handoff.safeUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-1.5 rounded-lg bg-teal-700 px-3.5 py-2 text-xs font-semibold text-white hover:bg-teal-800"
                        >
                          Open Survey in Browser
                          <ExternalLink className="h-3.5 w-3.5" />
                        </a>
                      </div>
                    </div>
                  )}
                </div>
              ) : (
                <div className="space-y-5">
                  <div className="flex items-center justify-between border-b border-slate-100 pb-3 dark:border-slate-800">
                    <div>
                      <h2 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                        {session.providerName}
                      </h2>
                      <p className="text-xs text-slate-500 dark:text-slate-400">
                        Domain: {session.destinationDomain} ·{' '}
                        {session.isSimulatedSandbox ? 'Verified Local Sandbox' : 'Companion Session'}
                      </p>
                    </div>
                    <StatusText tone="accent" label="Awaiting Your Feedback" />
                  </div>

                  {/* Questions separated honestly by category */}
                  <div className="space-y-4">
                    {session.questions.map((q: SurveyQuestion) => {
                      const val = q.userAnswer ?? q.autoFilledValue ?? '';
                      return (
                        <div
                          key={q.id}
                          className="rounded-lg border border-slate-200 p-4 text-xs dark:border-slate-800"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-medium text-slate-500 dark:text-slate-400">
                              {q.category === 'transaction_fact'
                                ? 'Category 1 · Verified Receipt Fact'
                                : q.category === 'customer_experience'
                                  ? 'Category 2 · Your Customer Experience (Required)'
                                  : 'Category 3 · Optional Comment (Your Words Only)'}
                            </span>
                            {q.autoFillReason && (
                              <span className="text-emerald-700 dark:text-emerald-400">
                                {q.autoFillReason}
                              </span>
                            )}
                          </div>

                          <label className="mt-2 block font-medium text-sm text-slate-900 dark:text-slate-100">
                            {q.prompt}
                            {q.options && q.options.length > 0 ? (
                              <select
                                value={String(val)}
                                onChange={(e) => updateQuestionAnswer(q.id, e.target.value)}
                                className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                              >
                                <option value="">Select your genuine rating...</option>
                                {q.options.map((opt) => (
                                  <option key={opt} value={opt}>
                                    {opt}
                                  </option>
                                ))}
                              </select>
                            ) : (
                              <input
                                type={q.type === 'number' ? 'number' : 'text'}
                                value={String(val)}
                                onChange={(e) => updateQuestionAnswer(q.id, e.target.value)}
                                placeholder={
                                  q.category === 'optional_comment'
                                    ? 'Optional: enter notes from your real visit'
                                    : ''
                                }
                                className="mt-2 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                              />
                            )}
                          </label>
                        </div>
                      );
                    })}
                  </div>

                  {/* Explicit Authorization Checkpoint */}
                  <div className="rounded-lg border border-slate-200 bg-slate-50 p-4 text-xs dark:border-slate-800 dark:bg-slate-950">
                    <label className="flex items-start gap-2.5 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={explicitChecked}
                        onChange={(e) => setExplicitChecked(e.target.checked)}
                        className="mt-0.5 h-4 w-4 accent-teal-700"
                      />
                      <span className="text-slate-700 dark:text-slate-300">
                        I confirm that my customer experience answers reflect my real visit, and I
                        explicitly authorize SmartReceipt AI to submit this single survey to{' '}
                        <strong className="font-mono">{session.destinationDomain}</strong>.
                      </span>
                    </label>

                    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
                      {!preferences.browserAutomationEnabled && (
                        <span className="text-amber-700 dark:text-amber-400">
                          Automation disabled in Privacy &amp; Settings.
                        </span>
                      )}
                      <button
                        type="button"
                        disabled={
                          loadingAction ||
                          !explicitChecked ||
                          !preferences.browserAutomationEnabled
                        }
                        onClick={() => void handleAuthorizeAndSubmit()}
                        className="ml-auto inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                      >
                        {loadingAction ? (
                          <Loader2 className="h-4 w-4 animate-spin" />
                        ) : (
                          <ShieldCheck className="h-4 w-4" />
                        )}
                        Authorize &amp; Submit Survey
                      </button>
                    </div>
                  </div>
                </div>
              )}
            </section>
          </div>
        </div>
      )}
    </div>
  );
};
