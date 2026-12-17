import { Router } from 'express';
import type { ProviderRegistryEntry, RewardRecord, SurveySession } from '../../src/types/receipt.ts';
import {
  getPreferencesDb,
  getReceiptByIdDb,
  getSurveyByIdDb,
  getSurveySessionDb,
  listProvidersDb,
  listSurveysDb,
  logActivity,
  saveProviderDb,
  saveRewardDb,
  saveSurveySessionDb,
  upsertSurveyDb,
} from '../db/sqliteDb.ts';
import {
  executeAuthorizedSurveySubmission,
  extractSandboxSlug,
  getCompanionCapabilities,
  SIMULATED_SURVEYS,
} from '../services/automationBridge.ts';
import { applyVerifiedTransactionFacts, canAuthorizeSurveySubmission } from '../../src/utils/surveyAnswering.ts';
import { discoverSurveyFromReceipt, evaluateSurveyUrlTrust, isSurveyExpired } from '../../src/utils/surveyDiscovery.ts';

export const surveyRoutes = Router();

surveyRoutes.get('/', (_req, res) => {
  res.json({ surveys: listSurveysDb() });
});

surveyRoutes.get('/providers', (_req, res) => {
  res.json({
    providers: listProvidersDb(),
    companion: getCompanionCapabilities(),
  });
});

surveyRoutes.post('/providers', (req, res) => {
  try {
    const body = req.body as Partial<ProviderRegistryEntry>;
    if (!body.providerName || !Array.isArray(body.domains) || body.domains.length === 0) {
      res.status(400).json({
        error: {
          code: 'INVALID_PROVIDER',
          message: 'Provider name and at least one official domain are required.',
          recoverySteps: ['Enter a valid provider name and domain (e.g. feedback.example.com).'],
        },
      });
      return;
    }
    const entry: ProviderRegistryEntry = {
      id: body.id || `custom_${Date.now()}`,
      providerName: body.providerName.trim(),
      domains: body.domains.map((d) => d.trim().toLowerCase()).filter(Boolean),
      urlPatterns: Array.isArray(body.urlPatterns) ? body.urlPatterns : [],
      accessCodeRegex: body.accessCodeRegex || '^[A-Z0-9-]{6,24}$',
      capabilities: Array.isArray(body.capabilities) && body.capabilities.length > 0
        ? body.capabilities
        : ['browser_handoff'],
      knownRestrictions: Array.isArray(body.knownRestrictions)
        ? body.knownRestrictions
        : ['Custom provider adapter added by user.'],
      lastVerifiedDate: new Date().toISOString().slice(0, 10),
      isCustomAdapter: true,
      isSimulated: false,
    };
    const saved = saveProviderDb(entry);
    logActivity('survey', 'Added custom provider adapter', saved.providerName, 'ok');
    res.status(201).json({ provider: saved });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'PROVIDER_SAVE_FAILED',
        message: err instanceof Error ? err.message : 'Failed to save provider.',
        recoverySteps: ['Verify provider fields and retry.'],
      },
    });
  }
});

surveyRoutes.post('/discover', (req, res) => {
  try {
    const { receiptId, url, qrCodeUrl, accessCode, expirationDate, advertisedIncentive } = req.body || {};
    const receipt = receiptId ? getReceiptByIdDb(receiptId) : null;
    if (!receipt && !url && !qrCodeUrl) {
      res.status(400).json({
        error: {
          code: 'MISSING_SURVEY_INPUT',
          message: 'Provide a receiptId or survey URL to discover.',
          recoverySteps: ['Select a scanned receipt or paste a printed survey URL.'],
        },
      });
      return;
    }

    const providers = listProvidersDb();
    const targetReceipt = receipt || {
      id: `manual_${Date.now()}`,
      merchant: { name: 'Manual Survey Entry', address: '', phone: '', storeNumber: '', category: 'Retail' },
      qrRawText: qrCodeUrl || null,
      rawOcrText: url || '',
      survey: {
        id: `srv_manual_${Date.now()}`,
        receiptId: `manual_${Date.now()}`,
        merchantName: 'Manual Survey Entry',
        url: url || null,
        qrCodeUrl: qrCodeUrl || null,
        destinationDomain: null,
        providerId: null,
        providerName: 'Pending',
        accessCode: accessCode || null,
        validationNumber: null,
        expirationDate: expirationDate || null,
        advertisedIncentive: advertisedIncentive || null,
        isTrustworthyDomain: false,
        isSimulatedSandbox: false,
        capability: 'browser_handoff' as const,
        status: 'discovered' as const,
        confirmationNumber: null,
        rewardInstructions: null,
        completedAt: null,
        discoveredAt: new Date().toISOString(),
        source: 'manual' as const,
        confidence: 'high' as const,
      },
    };

    const trust = evaluateSurveyUrlTrust(url || qrCodeUrl || targetReceipt.survey?.url || null, providers);
    const discovered = discoverSurveyFromReceipt(targetReceipt, providers);
    if (!discovered) {
      res.status(404).json({
        error: {
          code: 'NO_SURVEY_FOUND',
          message: 'No valid survey URL or invitation code found on this receipt.',
          recoverySteps: ['Enter the printed survey website URL and access code manually.'],
        },
      });
      return;
    }

    if (receipt) {
      upsertSurveyDb(discovered);
    }

    res.json({ survey: discovered, trust });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'DISCOVERY_ERROR',
        message: err instanceof Error ? err.message : 'Survey discovery failed.',
        recoverySteps: ['Check URL formatting and retry.'],
      },
    });
  }
});

surveyRoutes.get('/simulate/:slug', (req, res) => {
  const def = SIMULATED_SURVEYS[req.params.slug.toLowerCase()];
  if (!def) {
    res.status(404).json({
      error: {
        code: 'SIMULATED_SURVEY_NOT_FOUND',
        message: 'Simulated survey environment not found.',
        recoverySteps: ['Use maple-market, harbor-bistro, or northstar-captcha sandbox slugs.'],
      },
    });
    return;
  }
  res.json({
    slug: def.slug,
    providerName: def.providerName,
    hasCaptcha: def.hasCaptcha,
    incentiveDescription: def.incentiveDescription,
    questions: def.questions,
  });
});

surveyRoutes.post('/:id/prepare', (req, res) => {
  try {
    const survey = getSurveyByIdDb(req.params.id);
    if (!survey) {
      res.status(404).json({
        error: {
          code: 'SURVEY_NOT_FOUND',
          message: 'Survey invitation not found.',
          recoverySteps: ['Discover survey from a saved receipt first.'],
        },
      });
      return;
    }

    if (isSurveyExpired(survey.expirationDate)) {
      survey.status = 'expired';
      upsertSurveyDb(survey);
      res.status(410).json({
        error: {
          code: 'EXPIRED_SURVEY',
          message: `This survey expired on ${survey.expirationDate}.`,
          recoverySteps: ['Scan a more recent receipt to participate in active surveys.'],
        },
      });
      return;
    }

    const receipt = getReceiptByIdDb(survey.receiptId);
    const slug = extractSandboxSlug(survey.url || survey.qrCodeUrl);
    const simDef = slug ? SIMULATED_SURVEYS[slug] : null;

    if (!simDef) {
      survey.status = 'handoff_required';
      upsertSurveyDb(survey);
      const session: SurveySession = {
        surveyId: survey.id,
        receiptId: survey.receiptId,
        providerName: survey.providerName,
        destinationUrl: survey.url || survey.qrCodeUrl || '',
        destinationDomain: survey.destinationDomain || '',
        isSimulatedSandbox: false,
        hasCaptcha: false,
        hasAntiBotBlock: false,
        questions: [],
        userFeedbackNotes: '',
        authorizationGranted: false,
        authorizationScope: 'none',
        authorizedAt: null,
        idempotencyKey: `idem_${survey.id}`,
        status: 'handoff_required',
        confirmationNumber: null,
        rewardInstructions: null,
        errorMessage:
          'External third-party survey website: SmartReceipt AI will not blindly automate unknown external forms. Use Safe Browser Handoff to complete it directly with your verified receipt facts copied.',
      };
      saveSurveySessionDb(session);
      res.json({ survey, session });
      return;
    }

    const filledQuestions = receipt
      ? applyVerifiedTransactionFacts(simDef.questions, receipt)
      : simDef.questions;

    const status = simDef.hasCaptcha ? 'blocked_captcha' : 'awaiting_feedback';
    survey.status = status;
    upsertSurveyDb(survey);

    const existingSession = getSurveySessionDb(survey.id);
    const resolvedQuestions = existingSession?.questions?.length
      ? receipt
        ? applyVerifiedTransactionFacts(existingSession.questions, receipt)
        : existingSession.questions
      : filledQuestions;
    const session: SurveySession = {
      surveyId: survey.id,
      receiptId: survey.receiptId,
      providerName: survey.providerName,
      destinationUrl: survey.url || survey.qrCodeUrl || '',
      destinationDomain: survey.destinationDomain || 'localhost',
      isSimulatedSandbox: true,
      hasCaptcha: simDef.hasCaptcha,
      hasAntiBotBlock: false,
      questions: resolvedQuestions,
      userFeedbackNotes: existingSession?.userFeedbackNotes || '',
      authorizationGranted: existingSession?.authorizationGranted || false,
      authorizationScope: existingSession?.authorizationScope || 'none',
      authorizedAt: existingSession?.authorizedAt || null,
      idempotencyKey: existingSession?.idempotencyKey || `idem_${survey.id}_${Date.now()}`,
      status,
      confirmationNumber: survey.confirmationNumber,
      rewardInstructions: survey.rewardInstructions,
      errorMessage: simDef.hasCaptcha
        ? 'CAPTCHA protection detected on this provider. Automated submission is blocked; please use manual browser handoff.'
        : null,
    };

    saveSurveySessionDb(session);
    logActivity('survey', 'Survey session prepared', `${survey.providerName} (${status})`, 'ok');
    res.json({ survey, session });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'PREPARE_FAILED',
        message: err instanceof Error ? err.message : 'Failed to prepare survey.',
        recoverySteps: ['Retry preparing the survey or open via browser handoff.'],
      },
    });
  }
});

surveyRoutes.post('/:id/authorize', (req, res) => {
  try {
    const survey = getSurveyByIdDb(req.params.id);
    const session = getSurveySessionDb(req.params.id);
    if (!survey || !session) {
      res.status(404).json({
        error: {
          code: 'SESSION_NOT_FOUND',
          message: 'Prepare the survey before requesting authorization.',
          recoverySteps: ['Click "Prepare Survey" first.'],
        },
      });
      return;
    }

    const { questions, userFeedbackNotes = '', explicitApproval } = req.body || {};
    if (Array.isArray(questions)) {
      session.questions = questions;
    }
    session.userFeedbackNotes = String(userFeedbackNotes || '');

    const check = canAuthorizeSurveySubmission(session);
    if (!check.allowed) {
      res.status(400).json({
        error: {
          code: session.hasCaptcha ? 'CAPTCHA_CHALLENGE' : 'MISSING_SURVEY_ANSWER',
          message: check.reasons[0] || 'Survey answers are incomplete.',
          recoverySteps: check.reasons,
        },
      });
      return;
    }

    if (explicitApproval !== true) {
      res.status(400).json({
        error: {
          code: 'AUTHORIZATION_REQUIRED',
          message: 'Explicit user confirmation is required to authorize survey submission.',
          recoverySteps: ['Review your answers and check the explicit submission authorization box.'],
        },
      });
      return;
    }

    session.authorizationGranted = true;
    session.authorizationScope = 'single_submission';
    session.authorizedAt = new Date().toISOString();
    session.status = 'authorized';
    saveSurveySessionDb(session);

    survey.status = 'authorized';
    upsertSurveyDb(survey);

    logActivity('survey', 'Survey submission authorized', `${survey.providerName} authorized for single submission`, 'ok');
    res.json({ survey, session });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'AUTHORIZE_FAILED',
        message: err instanceof Error ? err.message : 'Authorization failed.',
        recoverySteps: ['Verify all mandatory customer experience fields are completed.'],
      },
    });
  }
});

surveyRoutes.post('/:id/submit', async (req, res) => {
  try {
    const prefs = getPreferencesDb();
    if (!prefs.browserAutomationEnabled) {
      res.status(403).json({
        error: {
          code: 'AUTOMATION_DISABLED',
          message: 'Survey automation is disabled in Privacy & Settings.',
          recoverySteps: ['Enable Browser Automation in Privacy & Settings or complete manually via browser handoff.'],
        },
      });
      return;
    }

    const survey = getSurveyByIdDb(req.params.id);
    const session = getSurveySessionDb(req.params.id);
    if (!survey || !session) {
      res.status(404).json({
        error: {
          code: 'SESSION_NOT_FOUND',
          message: 'Survey session not found.',
          recoverySteps: ['Prepare and authorize the survey first.'],
        },
      });
      return;
    }

    // Idempotent return if already verified
    if (survey.status === 'submitted_verified' && survey.confirmationNumber) {
      res.json({ survey, session, alreadySubmitted: true });
      return;
    }

    const idempotencyHeader = req.header('Idempotency-Key') || req.body?.idempotencyKey;
    if (idempotencyHeader && idempotencyHeader !== session.idempotencyKey) {
      session.idempotencyKey = idempotencyHeader;
    }

    if (!session.authorizationGranted) {
      res.status(403).json({
        error: {
          code: 'SUBMISSION_NOT_AUTHORIZED',
          message: 'Uploading a receipt never authorizes survey submission. Explicit authorization is required.',
          recoverySteps: ['Complete customer experience answers and click Authorize Submission first.'],
        },
      });
      return;
    }

    const result = await executeAuthorizedSurveySubmission(session, prefs.requestDelayMs);
    if (!result.verified || !result.confirmationNumber) {
      session.status = result.errorCode === 'CAPTCHA_CHALLENGE' ? 'blocked_captcha' : 'failed';
      session.errorMessage = result.errorMessage || 'Survey submission could not be verified.';
      saveSurveySessionDb(session);

      survey.status = session.status;
      upsertSurveyDb(survey);

      logActivity('survey', 'Survey submission stopped', session.errorMessage, 'warning');
      res.status(422).json({
        error: {
          code: result.errorCode || 'SUBMISSION_FAILED',
          message: session.errorMessage,
          recoverySteps: [
            'Use Manual Browser Handoff to complete the survey directly.',
            'Verify the access code matches the printed receipt.',
          ],
        },
      });
      return;
    }

    const now = new Date().toISOString();
    session.status = 'submitted_verified';
    session.confirmationNumber = result.confirmationNumber;
    session.rewardInstructions = result.rewardInstructions;
    session.errorMessage = null;
    saveSurveySessionDb(session);

    survey.status = 'submitted_verified';
    survey.confirmationNumber = result.confirmationNumber;
    survey.rewardInstructions = result.rewardInstructions;
    survey.completedAt = now;
    upsertSurveyDb(survey);

    // Update or create verified reward record (completion_confirmed, never marked redeemed until user redeems)
    const slug = extractSandboxSlug(survey.url || survey.qrCodeUrl);
    const simDef = slug ? SIMULATED_SURVEYS[slug] : null;
    const desc = survey.advertisedIncentive || simDef?.incentiveDescription || 'Verified Survey Completion Reward';
    const dollarMatch = desc.match(/\$(\d+(?:\.\d{1,2})?)/);

    const reward: RewardRecord = {
      id: `rwd_${survey.receiptId}`,
      receiptId: survey.receiptId,
      surveyId: survey.id,
      providerName: survey.merchantName || survey.providerName,
      category: desc.toLowerCase().includes('free') ? 'free_product' : 'coupon',
      description: desc,
      advertisedValue: dollarMatch ? parseFloat(dollarMatch[1]) : null,
      currency: 'USD',
      rewardCode: result.confirmationNumber,
      confirmationReference: result.confirmationNumber,
      status: 'issued',
      earnedDate: now.slice(0, 10),
      expirationDate:
        survey.expirationDate || new Date(Date.now() + 30 * 86400000).toISOString().slice(0, 10),
      redemptionInstructions: result.rewardInstructions,
      redeemedAt: null,
      createdAt: now,
    };
    saveRewardDb(reward);

    logActivity(
      'survey',
      'Survey verified and reward issued',
      `${survey.providerName} · Confirmation ${result.confirmationNumber}`,
      'ok'
    );

    res.json({ survey, session, reward });
  } catch (err) {
    res.status(500).json({
      error: {
        code: 'SUBMISSION_ERROR',
        message: err instanceof Error ? err.message : 'Unexpected submission error.',
        recoverySteps: ['Retry or complete via browser handoff.'],
      },
    });
  }
});

surveyRoutes.get('/:id/status', (req, res) => {
  const survey = getSurveyByIdDb(req.params.id);
  if (!survey) {
    res.status(404).json({
      error: {
        code: 'SURVEY_NOT_FOUND',
        message: 'Survey not found.',
        recoverySteps: ['Return to Survey Center.'],
      },
    });
    return;
  }
  const session = getSurveySessionDb(req.params.id);
  res.json({ survey, session });
});
