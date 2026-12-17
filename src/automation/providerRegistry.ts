import type { ProviderRegistryEntry } from '../types/receipt';

/**
 * Default configurable provider registry.
 * Includes simulated local sandbox providers for safe testing and common
 * major survey platform patterns (which default to browser handoff unless
 * explicitly verified & permitted).
 */
export const DEFAULT_PROVIDER_REGISTRY: ProviderRegistryEntry[] = [
  {
    id: 'sandbox_maple_market',
    providerName: 'Maple Street Market Feedback (Local Sandbox)',
    domains: ['localhost', '127.0.0.1'],
    urlPatterns: ['/survey-sandbox/maple-market', '/api/surveys/simulate/maple-market'],
    accessCodeRegex: '^MSM-[0-9]{4}-[0-9]{4}$',
    capabilities: ['desktop_companion', 'browser_handoff'],
    knownRestrictions: ['Simulated local test environment — safe for end-to-end verification.'],
    lastVerifiedDate: '2026-12-17',
    isSimulated: true,
  },
  {
    id: 'sandbox_harbor_bistro',
    providerName: 'Harbor Bistro Guest Survey (Local Sandbox)',
    domains: ['localhost', '127.0.0.1'],
    urlPatterns: ['/survey-sandbox/harbor-bistro', '/api/surveys/simulate/harbor-bistro'],
    accessCodeRegex: '^HB-[0-9]{6}$',
    capabilities: ['desktop_companion', 'browser_handoff'],
    knownRestrictions: ['Simulated local test environment — tests multi-step restaurant survey & tip verification.'],
    lastVerifiedDate: '2026-12-17',
    isSimulated: true,
  },
  {
    id: 'sandbox_captcha_shield',
    providerName: 'Northstar Fuel Survey (Protected Sandbox)',
    domains: ['localhost', '127.0.0.1'],
    urlPatterns: ['/survey-sandbox/northstar-captcha', '/api/surveys/simulate/northstar-captcha'],
    accessCodeRegex: '^NF-[A-Z0-9]{6}$',
    capabilities: ['browser_handoff', 'manual_only'],
    knownRestrictions: ['Contains CAPTCHA challenge — automated submission strictly stops and offers manual handoff.'],
    lastVerifiedDate: '2026-12-17',
    isSimulated: true,
  },
  {
    id: 'platform_smg_pattern',
    providerName: 'SMG / TellTheStore Survey Pattern',
    domains: ['tellthebell.com', 'mybkexperience.com', 'talktohannaford.com', 'tellpizzahut.com'],
    urlPatterns: ['Survey.aspx', '/Index.aspx'],
    accessCodeRegex: '^[0-9]{4}-[0-9]{4}-[0-9]{4}-[0-9]{4}$',
    capabilities: ['browser_handoff'],
    knownRestrictions: [
      'External third-party site: requires user verification and manual browser handoff unless explicit local companion adapter is configured.',
    ],
    lastVerifiedDate: '2026-12-01',
  },
  {
    id: 'platform_medallia_pattern',
    providerName: 'Medallia Feedback Pattern',
    domains: ['survey.medallia.com', 'tellhomedepot.com', 'walgreenslistens.com'],
    urlPatterns: ['/survey/', 'survey.medallia.com'],
    accessCodeRegex: '^[A-Z0-9]{6,18}$',
    capabilities: ['browser_handoff'],
    knownRestrictions: [
      'External site may enforce rate limits or bot checks. Never bypass CAPTCHA or access controls.',
    ],
    lastVerifiedDate: '2026-12-01',
  },
  {
    id: 'platform_qualtrics_pattern',
    providerName: 'Qualtrics CX Survey Pattern',
    domains: ['qualtrics.com'],
    urlPatterns: ['/jfe/form/'],
    accessCodeRegex: '^[A-Z0-9-]{6,24}$',
    capabilities: ['browser_handoff'],
    knownRestrictions: ['External survey host — verify domain authenticity before submission.'],
    lastVerifiedDate: '2026-12-01',
  },
];

export function matchProviderInRegistry(
  url: string | null,
  registry: ProviderRegistryEntry[] = DEFAULT_PROVIDER_REGISTRY
): ProviderRegistryEntry | null {
  if (!url) return null;
  let parsed: URL;
  try {
    parsed = new URL(url);
  } catch {
    return null;
  }

  const host = parsed.hostname.toLowerCase();
  const fullPath = `${parsed.hostname}${parsed.pathname}`.toLowerCase();

  // Check simulated/specific URL pattern matches first
  for (const entry of registry) {
    const domainMatches = entry.domains.some(
      (d) => host === d.toLowerCase() || host.endsWith(`.${d.toLowerCase()}`)
    );
    const patternMatches =
      entry.urlPatterns.length === 0 ||
      entry.urlPatterns.some((p) => fullPath.includes(p.toLowerCase()));
    if (domainMatches && patternMatches) {
      return entry;
    }
  }
  return null;
}
