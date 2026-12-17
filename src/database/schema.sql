-- SmartReceipt AI Local SQLite Schema

CREATE TABLE IF NOT EXISTS schema_migrations (
  version INTEGER PRIMARY KEY,
  name TEXT NOT NULL,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS receipts (
  id TEXT PRIMARY KEY,
  image_hash TEXT NOT NULL,
  encrypted_image_id TEXT,
  raw_ocr_text TEXT NOT NULL DEFAULT '',
  qr_raw_text TEXT,
  merchant_name TEXT NOT NULL,
  merchant_address TEXT NOT NULL DEFAULT '',
  merchant_phone TEXT NOT NULL DEFAULT '',
  merchant_store_number TEXT NOT NULL DEFAULT '',
  merchant_category TEXT NOT NULL DEFAULT 'General Retail',
  receipt_number TEXT NOT NULL DEFAULT '',
  transaction_date TEXT NOT NULL DEFAULT '',
  transaction_time TEXT NOT NULL DEFAULT '',
  cashier TEXT NOT NULL DEFAULT '',
  register_id TEXT NOT NULL DEFAULT '',
  payment_method TEXT NOT NULL DEFAULT '',
  currency TEXT NOT NULL DEFAULT 'USD',
  subtotal REAL NOT NULL DEFAULT 0,
  tax REAL NOT NULL DEFAULT 0,
  tip REAL NOT NULL DEFAULT 0,
  discount REAL NOT NULL DEFAULT 0,
  total REAL NOT NULL DEFAULT 0,
  field_confidence_json TEXT NOT NULL DEFAULT '{}',
  warnings_json TEXT NOT NULL DEFAULT '[]',
  validation_passed INTEGER NOT NULL DEFAULT 0,
  is_test_fixture INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_receipts_image_hash ON receipts(image_hash);
CREATE INDEX IF NOT EXISTS idx_receipts_date ON receipts(transaction_date);
CREATE INDEX IF NOT EXISTS idx_receipts_merchant ON receipts(merchant_name);

CREATE TABLE IF NOT EXISTS receipt_items (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  name TEXT NOT NULL,
  quantity REAL NOT NULL DEFAULT 1,
  unit_price REAL NOT NULL DEFAULT 0,
  line_total REAL NOT NULL DEFAULT 0,
  category TEXT NOT NULL DEFAULT 'Uncategorized',
  discount REAL NOT NULL DEFAULT 0,
  source TEXT NOT NULL DEFAULT 'ocr',
  confidence TEXT NOT NULL DEFAULT 'medium',
  FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_items_receipt ON receipt_items(receipt_id);

CREATE TABLE IF NOT EXISTS surveys (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  merchant_name TEXT NOT NULL,
  url TEXT,
  qr_code_url TEXT,
  destination_domain TEXT,
  provider_id TEXT,
  provider_name TEXT NOT NULL,
  access_code TEXT,
  validation_number TEXT,
  expiration_date TEXT,
  advertised_incentive TEXT,
  is_trustworthy_domain INTEGER NOT NULL DEFAULT 0,
  is_simulated_sandbox INTEGER NOT NULL DEFAULT 0,
  capability TEXT NOT NULL DEFAULT 'browser_handoff',
  status TEXT NOT NULL DEFAULT 'discovered',
  confirmation_number TEXT,
  reward_instructions TEXT,
  completed_at TEXT,
  discovered_at TEXT NOT NULL,
  source TEXT NOT NULL DEFAULT 'ocr',
  confidence TEXT NOT NULL DEFAULT 'medium',
  FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_surveys_receipt ON surveys(receipt_id);
CREATE INDEX IF NOT EXISTS idx_surveys_status ON surveys(status);

CREATE TABLE IF NOT EXISTS survey_sessions (
  survey_id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  questions_json TEXT NOT NULL DEFAULT '[]',
  user_feedback_notes TEXT NOT NULL DEFAULT '',
  authorization_granted INTEGER NOT NULL DEFAULT 0,
  authorization_scope TEXT NOT NULL DEFAULT 'none',
  authorized_at TEXT,
  idempotency_key TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'discovered',
  confirmation_number TEXT,
  reward_instructions TEXT,
  error_message TEXT,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (survey_id) REFERENCES surveys(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS rewards (
  id TEXT PRIMARY KEY,
  receipt_id TEXT NOT NULL,
  survey_id TEXT,
  provider_name TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'coupon',
  description TEXT NOT NULL,
  advertised_value REAL,
  currency TEXT NOT NULL DEFAULT 'USD',
  reward_code TEXT,
  confirmation_reference TEXT,
  status TEXT NOT NULL DEFAULT 'advertised',
  earned_date TEXT,
  expiration_date TEXT,
  redemption_instructions TEXT,
  redeemed_at TEXT,
  created_at TEXT NOT NULL,
  FOREIGN KEY (receipt_id) REFERENCES receipts(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_rewards_status ON rewards(status);

CREATE TABLE IF NOT EXISTS provider_registry (
  id TEXT PRIMARY KEY,
  provider_name TEXT NOT NULL,
  domains_json TEXT NOT NULL DEFAULT '[]',
  url_patterns_json TEXT NOT NULL DEFAULT '[]',
  access_code_regex TEXT NOT NULL DEFAULT '',
  capabilities_json TEXT NOT NULL DEFAULT '[]',
  known_restrictions_json TEXT NOT NULL DEFAULT '[]',
  last_verified_date TEXT NOT NULL,
  is_custom_adapter INTEGER NOT NULL DEFAULT 0,
  is_simulated INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS preferences (
  key TEXT PRIMARY KEY,
  value_json TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS activity_logs (
  id TEXT PRIMARY KEY,
  timestamp TEXT NOT NULL,
  category TEXT NOT NULL,
  action TEXT NOT NULL,
  detail TEXT NOT NULL,
  status TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_logs_ts ON activity_logs(timestamp DESC);
