import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  ActivityLogEntry,
  PrivacyPreferences,
  ProviderRegistryEntry,
  ReceiptItem,
  ReceiptRecord,
  RewardRecord,
  SurveyInvitation,
  SurveySession,
} from '../../src/types/receipt.ts';
import { DEFAULT_PROVIDER_REGISTRY } from '../../src/automation/providerRegistry.ts';

const DATA_DIR = path.resolve(process.cwd(), 'data');
const DB_PATH = path.resolve(DATA_DIR, 'smartreceipt.db');

let dbInstance: DatabaseSync | null = null;

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  fs.mkdirSync(DATA_DIR, { recursive: true });
  const db = new DatabaseSync(DB_PATH);
  db.exec('PRAGMA foreign_keys = ON;');
  db.exec('PRAGMA journal_mode = WAL;');

  const schemaPath = path.resolve(process.cwd(), 'src', 'database', 'schema.sql');
  const schemaSql = fs.readFileSync(schemaPath, 'utf8');
  db.exec(schemaSql);

  runMigrations(db);
  seedDefaults(db);

  dbInstance = db;
  return db;
}

function runMigrations(db: DatabaseSync): void {
  const row = db
    .prepare('SELECT MAX(version) as maxVer FROM schema_migrations')
    .get() as { maxVer: number | null } | undefined;
  const currentVersion = row?.maxVer ?? 0;
  if (currentVersion < 1) {
    db.prepare(
      'INSERT OR IGNORE INTO schema_migrations (version, name, applied_at) VALUES (?, ?, ?)'
    ).run(1, '001_initial', new Date().toISOString());
  }
}

function seedDefaults(db: DatabaseSync): void {
  const providerCount = db
    .prepare('SELECT COUNT(*) as cnt FROM provider_registry')
    .get() as { cnt: number };
  if (providerCount.cnt === 0) {
    const insertProv = db.prepare(`
      INSERT OR IGNORE INTO provider_registry (
        id, provider_name, domains_json, url_patterns_json, access_code_regex,
        capabilities_json, known_restrictions_json, last_verified_date,
        is_custom_adapter, is_simulated
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const p of DEFAULT_PROVIDER_REGISTRY) {
      insertProv.run(
        p.id,
        p.providerName,
        JSON.stringify(p.domains),
        JSON.stringify(p.urlPatterns),
        p.accessCodeRegex,
        JSON.stringify(p.capabilities),
        JSON.stringify(p.knownRestrictions),
        p.lastVerifiedDate,
        p.isCustomAdapter ? 1 : 0,
        p.isSimulated ? 1 : 0
      );
    }
  }

  const prefRow = db.prepare('SELECT value_json FROM preferences WHERE key = ?').get('privacy');
  if (!prefRow) {
    const defaultPrefs: PrivacyPreferences = {
      geminiEnabled: true,
      localOcrOnly: false,
      browserAutomationEnabled: true,
      requireExplicitSubmissionApproval: true,
      requestDelayMs: 800,
      darkMode: false,
      defaultCurrency: 'USD',
      encryptLocalImages: true,
    };
    db.prepare('INSERT INTO preferences (key, value_json) VALUES (?, ?)').run(
      'privacy',
      JSON.stringify(defaultPrefs)
    );
  }
}

export function logActivity(
  category: ActivityLogEntry['category'],
  action: string,
  detail: string,
  status: ActivityLogEntry['status'] = 'ok'
): void {
  const db = getDb();
  const id = `log_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  db.prepare(
    'INSERT INTO activity_logs (id, timestamp, category, action, detail, status) VALUES (?, ?, ?, ?, ?, ?)'
  ).run(id, new Date().toISOString(), category, action, detail.slice(0, 400), status);
}

export function listActivityLogs(limit = 100): ActivityLogEntry[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM activity_logs ORDER BY timestamp DESC LIMIT ?')
    .all(limit) as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    timestamp: String(r.timestamp),
    category: r.category as ActivityLogEntry['category'],
    action: String(r.action),
    detail: String(r.detail),
    status: r.status as ActivityLogEntry['status'],
  }));
}

function hydrateReceiptRow(row: Record<string, unknown>, db: DatabaseSync): ReceiptRecord {
  const id = String(row.id);
  const itemRows = db
    .prepare('SELECT * FROM receipt_items WHERE receipt_id = ?')
    .all(id) as Array<Record<string, unknown>>;
  const items: ReceiptItem[] = itemRows.map((it) => ({
    id: String(it.id),
    name: String(it.name),
    quantity: Number(it.quantity),
    unitPrice: Number(it.unit_price),
    lineTotal: Number(it.line_total),
    category: String(it.category),
    discount: Number(it.discount),
    source: it.source as ReceiptItem['source'],
    confidence: it.confidence as ReceiptItem['confidence'],
  }));

  const surveyRow = db
    .prepare('SELECT * FROM surveys WHERE receipt_id = ?')
    .get(id) as Record<string, unknown> | undefined;

  const survey = surveyRow ? hydrateSurveyRow(surveyRow) : null;

  return {
    id,
    imageHash: String(row.image_hash),
    encryptedImageId: row.encrypted_image_id ? String(row.encrypted_image_id) : null,
    rawOcrText: String(row.raw_ocr_text || ''),
    qrRawText: row.qr_raw_text ? String(row.qr_raw_text) : null,
    merchant: {
      name: String(row.merchant_name || ''),
      address: String(row.merchant_address || ''),
      phone: String(row.merchant_phone || ''),
      storeNumber: String(row.merchant_store_number || ''),
      category: String(row.merchant_category || 'General Retail'),
    },
    transaction: {
      receiptNumber: String(row.receipt_number || ''),
      date: String(row.transaction_date || ''),
      time: String(row.transaction_time || ''),
      cashier: String(row.cashier || ''),
      register: String(row.register_id || ''),
      paymentMethod: String(row.payment_method || ''),
      currency: String(row.currency || 'USD'),
    },
    items,
    financials: {
      subtotal: Number(row.subtotal || 0),
      tax: Number(row.tax || 0),
      tip: Number(row.tip || 0),
      discount: Number(row.discount || 0),
      total: Number(row.total || 0),
      currency: String(row.currency || 'USD'),
    },
    survey,
    fieldConfidence: JSON.parse(String(row.field_confidence_json || '{}')),
    warnings: JSON.parse(String(row.warnings_json || '[]')),
    validationPassed: Boolean(row.validation_passed),
    isTestFixture: Boolean(row.is_test_fixture),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
  };
}

export function hydrateSurveyRow(row: Record<string, unknown>): SurveyInvitation {
  return {
    id: String(row.id),
    receiptId: String(row.receipt_id),
    merchantName: String(row.merchant_name),
    url: row.url ? String(row.url) : null,
    qrCodeUrl: row.qr_code_url ? String(row.qr_code_url) : null,
    destinationDomain: row.destination_domain ? String(row.destination_domain) : null,
    providerId: row.provider_id ? String(row.provider_id) : null,
    providerName: String(row.provider_name),
    accessCode: row.access_code ? String(row.access_code) : null,
    validationNumber: row.validation_number ? String(row.validation_number) : null,
    expirationDate: row.expiration_date ? String(row.expiration_date) : null,
    advertisedIncentive: row.advertised_incentive ? String(row.advertised_incentive) : null,
    isTrustworthyDomain: Boolean(row.is_trustworthy_domain),
    isSimulatedSandbox: Boolean(row.is_simulated_sandbox),
    capability: row.capability as SurveyInvitation['capability'],
    status: row.status as SurveyInvitation['status'],
    confirmationNumber: row.confirmation_number ? String(row.confirmation_number) : null,
    rewardInstructions: row.reward_instructions ? String(row.reward_instructions) : null,
    completedAt: row.completed_at ? String(row.completed_at) : null,
    discoveredAt: String(row.discovered_at),
    source: row.source as SurveyInvitation['source'],
    confidence: row.confidence as SurveyInvitation['confidence'],
  };
}

export function listReceiptsDb(): ReceiptRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM receipts ORDER BY created_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => hydrateReceiptRow(r, db));
}

export function getReceiptByIdDb(id: string): ReceiptRecord | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM receipts WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return row ? hydrateReceiptRow(row, db) : null;
}

export function saveReceiptDb(receipt: ReceiptRecord): ReceiptRecord {
  const db = getDb();
  db.exec('BEGIN');
  try {
    db.prepare(`
      INSERT INTO receipts (
        id, image_hash, encrypted_image_id, raw_ocr_text, qr_raw_text,
        merchant_name, merchant_address, merchant_phone, merchant_store_number, merchant_category,
        receipt_number, transaction_date, transaction_time, cashier, register_id, payment_method,
        currency, subtotal, tax, tip, discount, total,
        field_confidence_json, warnings_json, validation_passed, is_test_fixture,
        created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        image_hash = excluded.image_hash,
        encrypted_image_id = excluded.encrypted_image_id,
        raw_ocr_text = excluded.raw_ocr_text,
        qr_raw_text = excluded.qr_raw_text,
        merchant_name = excluded.merchant_name,
        merchant_address = excluded.merchant_address,
        merchant_phone = excluded.merchant_phone,
        merchant_store_number = excluded.merchant_store_number,
        merchant_category = excluded.merchant_category,
        receipt_number = excluded.receipt_number,
        transaction_date = excluded.transaction_date,
        transaction_time = excluded.transaction_time,
        cashier = excluded.cashier,
        register_id = excluded.register_id,
        payment_method = excluded.payment_method,
        currency = excluded.currency,
        subtotal = excluded.subtotal,
        tax = excluded.tax,
        tip = excluded.tip,
        discount = excluded.discount,
        total = excluded.total,
        field_confidence_json = excluded.field_confidence_json,
        warnings_json = excluded.warnings_json,
        validation_passed = excluded.validation_passed,
        is_test_fixture = excluded.is_test_fixture,
        updated_at = excluded.updated_at
    `).run(
      receipt.id,
      receipt.imageHash,
      receipt.encryptedImageId,
      receipt.rawOcrText,
      receipt.qrRawText,
      receipt.merchant.name,
      receipt.merchant.address,
      receipt.merchant.phone,
      receipt.merchant.storeNumber,
      receipt.merchant.category,
      receipt.transaction.receiptNumber,
      receipt.transaction.date,
      receipt.transaction.time,
      receipt.transaction.cashier,
      receipt.transaction.register,
      receipt.transaction.paymentMethod,
      receipt.financials.currency || receipt.transaction.currency || 'USD',
      receipt.financials.subtotal,
      receipt.financials.tax,
      receipt.financials.tip,
      receipt.financials.discount,
      receipt.financials.total,
      JSON.stringify(receipt.fieldConfidence || {}),
      JSON.stringify(receipt.warnings || []),
      receipt.validationPassed ? 1 : 0,
      receipt.isTestFixture ? 1 : 0,
      receipt.createdAt,
      receipt.updatedAt
    );

    db.prepare('DELETE FROM receipt_items WHERE receipt_id = ?').run(receipt.id);
    const insItem = db.prepare(`
      INSERT INTO receipt_items (
        id, receipt_id, name, quantity, unit_price, line_total, category, discount, source, confidence
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    for (const it of receipt.items) {
      insItem.run(
        it.id,
        receipt.id,
        it.name,
        it.quantity,
        it.unitPrice,
        it.lineTotal,
        it.category,
        it.discount,
        it.source,
        it.confidence
      );
    }

    if (receipt.survey) {
      upsertSurveyDb(receipt.survey);
      // Record advertised incentive only as "advertised" (never received) if not yet tracked
      if (receipt.survey.advertisedIncentive) {
        const existingReward = db
          .prepare('SELECT id FROM rewards WHERE receipt_id = ?')
          .get(receipt.id);
        if (!existingReward) {
          const rw: RewardRecord = {
            id: `rwd_${receipt.id}`,
            receiptId: receipt.id,
            surveyId: receipt.survey.id,
            providerName: receipt.merchant.name || receipt.survey.providerName,
            category: inferRewardCategory(receipt.survey.advertisedIncentive),
            description: receipt.survey.advertisedIncentive,
            advertisedValue: extractDollarValue(receipt.survey.advertisedIncentive),
            currency: receipt.financials.currency || 'USD',
            rewardCode: null,
            confirmationReference: null,
            status: 'advertised',
            earnedDate: null,
            expirationDate: receipt.survey.expirationDate,
            redemptionInstructions: 'Complete and verify the associated receipt survey to earn this incentive.',
            redeemedAt: null,
            createdAt: new Date().toISOString(),
          };
          saveRewardDb(rw);
        }
      }
    }

    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }

  return getReceiptByIdDb(receipt.id) || receipt;
}

function inferRewardCategory(desc: string): RewardRecord['category'] {
  const lower = desc.toLowerCase();
  if (lower.includes('gift card')) return 'gift_card';
  if (lower.includes('sweepstake') || lower.includes('draw') || lower.includes('win')) return 'sweepstakes';
  if (lower.includes('point')) return 'loyalty_points';
  if (lower.includes('free')) return 'free_product';
  if (lower.includes('%') || lower.includes('off') || lower.includes('discount')) return 'discount';
  return 'coupon';
}

function extractDollarValue(desc: string): number | null {
  const m = desc.match(/\$(\d+(?:\.\d{1,2})?)/);
  return m ? parseFloat(m[1]) : null;
}

export function deleteReceiptDb(id: string): boolean {
  const db = getDb();
  const res = db.prepare('DELETE FROM receipts WHERE id = ?').run(id);
  return Number(res.changes) > 0;
}

export function upsertSurveyDb(survey: SurveyInvitation): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO surveys (
      id, receipt_id, merchant_name, url, qr_code_url, destination_domain,
      provider_id, provider_name, access_code, validation_number, expiration_date,
      advertised_incentive, is_trustworthy_domain, is_simulated_sandbox, capability,
      status, confirmation_number, reward_instructions, completed_at, discovered_at,
      source, confidence
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      receipt_id = excluded.receipt_id,
      merchant_name = excluded.merchant_name,
      url = excluded.url,
      qr_code_url = excluded.qr_code_url,
      destination_domain = excluded.destination_domain,
      provider_id = excluded.provider_id,
      provider_name = excluded.provider_name,
      access_code = excluded.access_code,
      validation_number = excluded.validation_number,
      expiration_date = excluded.expiration_date,
      advertised_incentive = excluded.advertised_incentive,
      is_trustworthy_domain = excluded.is_trustworthy_domain,
      is_simulated_sandbox = excluded.is_simulated_sandbox,
      capability = excluded.capability,
      status = excluded.status,
      confirmation_number = excluded.confirmation_number,
      reward_instructions = excluded.reward_instructions,
      completed_at = excluded.completed_at,
      discovered_at = excluded.discovered_at,
      source = excluded.source,
      confidence = excluded.confidence
  `).run(
    survey.id,
    survey.receiptId,
    survey.merchantName,
    survey.url,
    survey.qrCodeUrl,
    survey.destinationDomain,
    survey.providerId,
    survey.providerName,
    survey.accessCode,
    survey.validationNumber,
    survey.expirationDate,
    survey.advertisedIncentive,
    survey.isTrustworthyDomain ? 1 : 0,
    survey.isSimulatedSandbox ? 1 : 0,
    survey.capability,
    survey.status,
    survey.confirmationNumber,
    survey.rewardInstructions,
    survey.completedAt,
    survey.discoveredAt,
    survey.source,
    survey.confidence
  );
}

export function listSurveysDb(): SurveyInvitation[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM surveys ORDER BY discovered_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map(hydrateSurveyRow);
}

export function getSurveyByIdDb(id: string): SurveyInvitation | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM surveys WHERE id = ?')
    .get(id) as Record<string, unknown> | undefined;
  return row ? hydrateSurveyRow(row) : null;
}

export function saveSurveySessionDb(session: SurveySession): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO survey_sessions (
      survey_id, receipt_id, questions_json, user_feedback_notes,
      authorization_granted, authorization_scope, authorized_at,
      idempotency_key, status, confirmation_number, reward_instructions,
      error_message, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(survey_id) DO UPDATE SET
      receipt_id = excluded.receipt_id,
      questions_json = excluded.questions_json,
      user_feedback_notes = excluded.user_feedback_notes,
      authorization_granted = excluded.authorization_granted,
      authorization_scope = excluded.authorization_scope,
      authorized_at = excluded.authorized_at,
      idempotency_key = excluded.idempotency_key,
      status = excluded.status,
      confirmation_number = excluded.confirmation_number,
      reward_instructions = excluded.reward_instructions,
      error_message = excluded.error_message,
      updated_at = excluded.updated_at
  `).run(
    session.surveyId,
    session.receiptId,
    JSON.stringify(session.questions),
    session.userFeedbackNotes,
    session.authorizationGranted ? 1 : 0,
    session.authorizationScope,
    session.authorizedAt,
    session.idempotencyKey,
    session.status,
    session.confirmationNumber,
    session.rewardInstructions,
    session.errorMessage,
    new Date().toISOString()
  );
}

export function getSurveySessionDb(surveyId: string): SurveySession | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM survey_sessions WHERE survey_id = ?')
    .get(surveyId) as Record<string, unknown> | undefined;
  const survey = getSurveyByIdDb(surveyId);
  if (!row || !survey) return null;

  return {
    surveyId: String(row.survey_id),
    receiptId: String(row.receipt_id),
    providerName: survey.providerName,
    destinationUrl: survey.url || survey.qrCodeUrl || '',
    destinationDomain: survey.destinationDomain || '',
    isSimulatedSandbox: survey.isSimulatedSandbox,
    hasCaptcha: survey.status === 'blocked_captcha',
    hasAntiBotBlock: false,
    questions: JSON.parse(String(row.questions_json || '[]')),
    userFeedbackNotes: String(row.user_feedback_notes || ''),
    authorizationGranted: Boolean(row.authorization_granted),
    authorizationScope: row.authorization_scope as SurveySession['authorizationScope'],
    authorizedAt: row.authorized_at ? String(row.authorized_at) : null,
    idempotencyKey: String(row.idempotency_key),
    status: row.status as SurveySession['status'],
    confirmationNumber: row.confirmation_number ? String(row.confirmation_number) : null,
    rewardInstructions: row.reward_instructions ? String(row.reward_instructions) : null,
    errorMessage: row.error_message ? String(row.error_message) : null,
  };
}

export function listRewardsDb(): RewardRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM rewards ORDER BY created_at DESC')
    .all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    receiptId: String(r.receipt_id),
    surveyId: r.survey_id ? String(r.survey_id) : null,
    providerName: String(r.provider_name),
    category: r.category as RewardRecord['category'],
    description: String(r.description),
    advertisedValue: r.advertised_value !== null ? Number(r.advertised_value) : null,
    currency: String(r.currency || 'USD'),
    rewardCode: r.reward_code ? String(r.reward_code) : null,
    confirmationReference: r.confirmation_reference ? String(r.confirmation_reference) : null,
    status: r.status as RewardRecord['status'],
    earnedDate: r.earned_date ? String(r.earned_date) : null,
    expirationDate: r.expiration_date ? String(r.expiration_date) : null,
    redemptionInstructions: r.redemption_instructions ? String(r.redemption_instructions) : null,
    redeemedAt: r.redeemed_at ? String(r.redeemed_at) : null,
    createdAt: String(r.created_at),
  }));
}

export function saveRewardDb(reward: RewardRecord): RewardRecord {
  const db = getDb();
  db.prepare(`
    INSERT INTO rewards (
      id, receipt_id, survey_id, provider_name, category, description,
      advertised_value, currency, reward_code, confirmation_reference,
      status, earned_date, expiration_date, redemption_instructions,
      redeemed_at, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      receipt_id = excluded.receipt_id,
      survey_id = excluded.survey_id,
      provider_name = excluded.provider_name,
      category = excluded.category,
      description = excluded.description,
      advertised_value = excluded.advertised_value,
      currency = excluded.currency,
      reward_code = excluded.reward_code,
      confirmation_reference = excluded.confirmation_reference,
      status = excluded.status,
      earned_date = excluded.earned_date,
      expiration_date = excluded.expiration_date,
      redemption_instructions = excluded.redemption_instructions,
      redeemed_at = excluded.redeemed_at
  `).run(
    reward.id,
    reward.receiptId,
    reward.surveyId,
    reward.providerName,
    reward.category,
    reward.description,
    reward.advertisedValue,
    reward.currency,
    reward.rewardCode,
    reward.confirmationReference,
    reward.status,
    reward.earnedDate,
    reward.expirationDate,
    reward.redemptionInstructions,
    reward.redeemedAt,
    reward.createdAt
  );
  return reward;
}

export function listProvidersDb(): ProviderRegistryEntry[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM provider_registry').all() as Array<Record<string, unknown>>;
  return rows.map((r) => ({
    id: String(r.id),
    providerName: String(r.provider_name),
    domains: JSON.parse(String(r.domains_json || '[]')),
    urlPatterns: JSON.parse(String(r.url_patterns_json || '[]')),
    accessCodeRegex: String(r.access_code_regex || ''),
    capabilities: JSON.parse(String(r.capabilities_json || '[]')),
    knownRestrictions: JSON.parse(String(r.known_restrictions_json || '[]')),
    lastVerifiedDate: String(r.last_verified_date),
    isCustomAdapter: Boolean(r.is_custom_adapter),
    isSimulated: Boolean(r.is_simulated),
  }));
}

export function saveProviderDb(provider: ProviderRegistryEntry): ProviderRegistryEntry {
  const db = getDb();
  db.prepare(`
    INSERT INTO provider_registry (
      id, provider_name, domains_json, url_patterns_json, access_code_regex,
      capabilities_json, known_restrictions_json, last_verified_date,
      is_custom_adapter, is_simulated
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    ON CONFLICT(id) DO UPDATE SET
      provider_name = excluded.provider_name,
      domains_json = excluded.domains_json,
      url_patterns_json = excluded.url_patterns_json,
      access_code_regex = excluded.access_code_regex,
      capabilities_json = excluded.capabilities_json,
      known_restrictions_json = excluded.known_restrictions_json,
      last_verified_date = excluded.last_verified_date,
      is_custom_adapter = excluded.is_custom_adapter,
      is_simulated = excluded.is_simulated
  `).run(
    provider.id,
    provider.providerName,
    JSON.stringify(provider.domains),
    JSON.stringify(provider.urlPatterns),
    provider.accessCodeRegex,
    JSON.stringify(provider.capabilities),
    JSON.stringify(provider.knownRestrictions),
    provider.lastVerifiedDate,
    provider.isCustomAdapter ? 1 : 0,
    provider.isSimulated ? 1 : 0
  );
  return provider;
}

export function getPreferencesDb(): PrivacyPreferences {
  const db = getDb();
  const row = db.prepare('SELECT value_json FROM preferences WHERE key = ?').get('privacy') as
    | { value_json: string }
    | undefined;
  if (!row) {
    seedDefaults(db);
    return getPreferencesDb();
  }
  return JSON.parse(row.value_json) as PrivacyPreferences;
}

export function savePreferencesDb(prefs: PrivacyPreferences): PrivacyPreferences {
  const db = getDb();
  db.prepare(
    'INSERT INTO preferences (key, value_json) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value_json = excluded.value_json'
  ).run('privacy', JSON.stringify(prefs));
  return prefs;
}

export function purgeAllDb(): void {
  const db = getDb();
  db.exec('BEGIN');
  try {
    db.exec('DELETE FROM survey_sessions;');
    db.exec('DELETE FROM rewards;');
    db.exec('DELETE FROM surveys;');
    db.exec('DELETE FROM receipt_items;');
    db.exec('DELETE FROM receipts;');
    db.exec('DELETE FROM activity_logs;');
    db.exec('COMMIT');
  } catch (err) {
    db.exec('ROLLBACK');
    throw err;
  }
}
