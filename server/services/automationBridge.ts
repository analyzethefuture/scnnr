import fs from 'node:fs';
import type { SurveyQuestion, SurveySession } from '../../src/types/receipt.ts';

export interface SimulatedSurveyDefinition {
  slug: string;
  providerName: string;
  hasCaptcha: boolean;
  requiresCodeRegex: RegExp;
  incentiveDescription: string;
  questions: SurveyQuestion[];
}

export const SIMULATED_SURVEYS: Record<string, SimulatedSurveyDefinition> = {
  'maple-market': {
    slug: 'maple-market',
    providerName: 'Maple Street Market Feedback (Local Sandbox)',
    hasCaptcha: false,
    requiresCodeRegex: /^MSM-\d{4}-\d{4}$/i,
    incentiveDescription: '$5 Off Next $30 Grocery Purchase Coupon',
    questions: [
      {
        id: 'q_access_code',
        prompt: 'Receipt Survey Access Code',
        type: 'text',
        category: 'transaction_fact',
        required: true,
      },
      {
        id: 'q_visit_date',
        prompt: 'Date of Store Visit',
        type: 'date',
        category: 'transaction_fact',
        required: true,
      },
      {
        id: 'q_total_spent',
        prompt: 'Total Amount Paid on Receipt',
        type: 'number',
        category: 'transaction_fact',
        required: true,
      },
      {
        id: 'q_overall_satisfaction',
        prompt: 'How satisfied were you with your shopping experience today? (1-5)',
        type: 'rating',
        category: 'customer_experience',
        required: true,
        options: ['1 - Very Dissatisfied', '2', '3 - Neutral', '4', '5 - Very Satisfied'],
      },
      {
        id: 'q_store_cleanliness',
        prompt: 'Were aisles and checkout lanes clean and well-stocked?',
        type: 'single_choice',
        category: 'customer_experience',
        required: true,
        options: ['Yes, completely', 'Mostly', 'Needs improvement'],
      },
      {
        id: 'q_optional_comment',
        prompt: 'Optional feedback in your own words (only submitted if you provide notes)',
        type: 'text',
        category: 'optional_comment',
        required: false,
      },
    ],
  },
  'harbor-bistro': {
    slug: 'harbor-bistro',
    providerName: 'Harbor Bistro Guest Survey (Local Sandbox)',
    hasCaptcha: false,
    requiresCodeRegex: /^HB-\d{6}$/i,
    incentiveDescription: 'Free Artisan Dessert or Espresso Voucher',
    questions: [
      {
        id: 'q_access_code',
        prompt: 'Receipt Survey Access Code',
        type: 'text',
        category: 'transaction_fact',
        required: true,
      },
      {
        id: 'q_visit_date',
        prompt: 'Date of Visit',
        type: 'date',
        category: 'transaction_fact',
        required: true,
      },
      {
        id: 'q_food_quality',
        prompt: 'How would you rate the food freshness and presentation? (1-5)',
        type: 'rating',
        category: 'customer_experience',
        required: true,
        options: ['1 - Poor', '2', '3 - Good', '4', '5 - Excellent'],
      },
      {
        id: 'q_issue_followup',
        prompt: 'What could our kitchen improve? (Shown only if rating is 1 or 2)',
        type: 'text',
        category: 'optional_comment',
        required: false,
        dependsOn: { questionId: 'q_food_quality', equals: '1 - Poor' },
      },
    ],
  },
  'northstar-captcha': {
    slug: 'northstar-captcha',
    providerName: 'Northstar Fuel Survey (Protected Sandbox)',
    hasCaptcha: true,
    requiresCodeRegex: /^NF-[A-Z0-9]{6}$/i,
    incentiveDescription: '10 cents/L Fuel Discount Validation Code',
    questions: [
      {
        id: 'q_access_code',
        prompt: 'Receipt Access Code',
        type: 'text',
        category: 'transaction_fact',
        required: true,
      },
    ],
  },
};

export function extractSandboxSlug(url: string | null): string | null {
  if (!url) return null;
  const m = url.match(/\/(?:survey-sandbox|api\/surveys\/simulate)\/([a-z0-9-]+)/i);
  return m ? m[1].toLowerCase() : null;
}

export function getCompanionCapabilities(): {
  chromiumAvailable: boolean;
  executablePath: string | null;
  mode: 'playwright_local_companion' | 'sandbox_http_runner';
} {
  const candidate = '/ms-playwright/chrome-headless-shell-linux64/chrome-headless-shell';
  const exists = fs.existsSync(candidate);
  return {
    chromiumAvailable: exists,
    executablePath: exists ? candidate : null,
    mode: exists ? 'playwright_local_companion' : 'sandbox_http_runner',
  };
}

/**
 * Executes an authorized survey submission against a simulated local sandbox
 * endpoint (or safe Playwright headless check against localhost sandbox ONLY).
 * Never submits to external third-party domains without explicit provider support.
 */
export async function executeAuthorizedSurveySubmission(
  session: SurveySession,
  delayMs = 500
): Promise<{
  verified: boolean;
  confirmationNumber: string | null;
  rewardInstructions: string | null;
  errorCode?: string;
  errorMessage?: string;
}> {
  if (delayMs > 0) {
    await new Promise((resolve) => setTimeout(resolve, Math.min(delayMs, 2000)));
  }

  const slug = extractSandboxSlug(session.destinationUrl);
  if (!slug || !SIMULATED_SURVEYS[slug]) {
    return {
      verified: false,
      confirmationNumber: null,
      rewardInstructions: null,
      errorCode: 'UNSUPPORTED_PROVIDER',
      errorMessage:
        'External third-party survey websites require manual browser handoff. Automated submission is restricted to verified compatible sandboxes and local companion adapters.',
    };
  }

  const def = SIMULATED_SURVEYS[slug];
  if (def.hasCaptcha || session.hasCaptcha) {
    return {
      verified: false,
      confirmationNumber: null,
      rewardInstructions: null,
      errorCode: 'CAPTCHA_CHALLENGE',
      errorMessage:
        'CAPTCHA challenge detected. SmartReceipt AI never bypasses CAPTCHAs or anti-bot controls. Please complete manually via browser handoff.',
    };
  }

  const codeAnswer = session.questions.find((q) => q.id === 'q_access_code');
  const codeVal = String(codeAnswer?.userAnswer ?? codeAnswer?.autoFilledValue ?? '').trim();
  if (!def.requiresCodeRegex.test(codeVal)) {
    return {
      verified: false,
      confirmationNumber: null,
      rewardInstructions: null,
      errorCode: 'INVALID_ACCESS_CODE',
      errorMessage: `Access code "${codeVal || '(empty)'}" failed provider format validation.`,
    };
  }

  // Build deterministic verified confirmation from simulated server response
  const suffix = Math.abs(
    Array.from(`${session.idempotencyKey}:${codeVal}`).reduce(
      (acc, ch) => ((acc << 5) - acc + ch.charCodeAt(0)) | 0,
      0
    )
  )
    .toString(36)
    .toUpperCase()
    .slice(0, 6)
    .padStart(6, '0');

  const confirmationNumber = `CONF-${slug.slice(0, 3).toUpperCase()}-${suffix}`;
  const rewardInstructions = `Present confirmation code ${confirmationNumber} on your receipt at ${def.providerName.replace(' (Local Sandbox)', '')} within 30 days to redeem: ${def.incentiveDescription}.`;

  return {
    verified: true,
    confirmationNumber,
    rewardInstructions,
  };
}

export function renderSimulatedSurveyHtml(slug: string, codeParam?: string): string {
  const def = SIMULATED_SURVEYS[slug];
  if (!def) {
    return `<!doctype html><html><body style="font-family:sans-serif;padding:2rem;"><h1>Simulated Survey Not Found</h1></body></html>`;
  }
  const safeCode = (codeParam || '').replace(/[^a-zA-Z0-9-]/g, '');
  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <title>${def.providerName}</title>
  <style>
    body { font-family: system-ui, sans-serif; max-width: 640px; margin: 2rem auto; padding: 1.5rem; color: #0f172a; background: #f8fafc; }
    .card { background: white; border: 1px solid #e2e8f0; border-radius: 12px; padding: 1.5rem; }
    .field { margin-bottom: 1rem; }
    label { display: block; font-weight: 600; margin-bottom: 0.25rem; font-size: 0.9rem; }
    input, select, textarea { width: 100%; padding: 0.5rem; border: 1px solid #cbd5e1; border-radius: 6px; box-sizing: border-box; }
    button { background: #0f766e; color: white; border: none; padding: 0.75rem 1.25rem; border-radius: 8px; font-weight: 600; cursor: pointer; }
  </style>
</head>
<body>
  <div class="card">
    <h1>${def.providerName}</h1>
    <p>Advertised Incentive: <strong>${def.incentiveDescription}</strong></p>
    ${
      def.hasCaptcha
        ? `<div id="captcha-challenge" style="padding:1rem;background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;margin-bottom:1rem;"><strong>CAPTCHA Verification Required:</strong> Please verify you are human before continuing.</div>`
        : ''
    }
    <form id="sim-survey-form" onsubmit="event.preventDefault(); document.getElementById('sim-result').style.display='block';">
      ${def.questions
        .map(
          (q) => `<div class="field">
        <label for="${q.id}">${q.prompt}</label>
        <input id="${q.id}" name="${q.id}" value="${q.id === 'q_access_code' ? safeCode : ''}" />
      </div>`
        )
        .join('')}
      <button type="submit">Submit Survey</button>
    </form>
    <div id="sim-result" style="display:none;margin-top:1rem;padding:1rem;background:#dcfce7;border:1px solid #16a34a;border-radius:8px;">
      Thank you! Survey submitted. Confirmation: <strong>SIM-CONFIRMED</strong>
    </div>
  </div>
</body>
</html>`;
}
