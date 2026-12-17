-- Local development seed data
-- Run with: bun db:seed:local
--
-- Passwords hashed with better-auth Scrypt (hashPassword())
--
-- | Email                    | Password       | Role  | Plan         | Credits |
-- |--------------------------|----------------|-------|--------------|---------|
-- | admin@example.com        | Admin1234!     | admin | professional | 600     |
-- | user@example.com         | User1234!      | user  | free         | 50      |
-- | pro@example.com          | Pro1234!       | user  | starter      | 200     |
-- | business@example.com     | Business1234!  | user  | business     | 1500    |
-- | agency@example.com       | Agency1234!    | user  | agency       | 4000    |

-- ─── Users ────────────────────────────────────────────────────────────────────
INSERT OR IGNORE INTO user (id, name, email, email_verified, role, created_at, updated_at)
VALUES
  ('seed-user-admin-0000-0000-000000000001', 'Admin User',    'admin@example.com',    1, 'admin', strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-user-basic-0000-0000-000000000002', 'Regular User',  'user@example.com',     1, 'user',  strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-user-pro-00-0000-0000-000000000003', 'Pro User',     'pro@example.com',      1, 'user',  strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-user-biz-0-0000-0000-000000000004', 'Business User', 'business@example.com', 1, 'user',  strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-user-agc-0-0000-0000-000000000005', 'Agency User',   'agency@example.com',   1, 'user',  strftime('%s', 'now'), strftime('%s', 'now'));

-- ─── Accounts (email/password credentials) ────────────────────────────────────
INSERT OR IGNORE INTO account (id, account_id, provider_id, user_id, password, created_at, updated_at)
VALUES
  (
    'seed-acct-admin-0000-0000-000000000001',
    'seed-user-admin-0000-0000-000000000001',
    'credential',
    'seed-user-admin-0000-0000-000000000001',
    '57d00aba5eceff18df12d7fbab7d868f:1c4002faf71e56720db990efb38fdc8ea9d08b01fc0980c3c4d3e070bab68a3a30d7decb946d9ad5eb0a39d6326e5ae5abb2f3022e40909a623d9cca3f6d940c',
    strftime('%s', 'now'),
    strftime('%s', 'now')
  ),
  (
    'seed-acct-basic-0000-0000-000000000002',
    'seed-user-basic-0000-0000-000000000002',
    'credential',
    'seed-user-basic-0000-0000-000000000002',
    'a929285ebecb9a7c477c3ba5e7a0f1d5:a2d27cc0710c7323c9624b64a772eadb851618940b3d27a02897e2aa0510f10a8206cced70a3d11df8a169bac9655fb8a3b9001d32cd756a7255b52b4c960940',
    strftime('%s', 'now'),
    strftime('%s', 'now')
  ),
  (
    'seed-acct-pro-000-0000-0000-000000000003',
    'seed-user-pro-00-0000-0000-000000000003',
    'credential',
    'seed-user-pro-00-0000-0000-000000000003',
    '0cf55ece59c99b90608c94b8d0e7ba7e:22e98c102cfe81ee8b38863eab49c86b0e838986ddf52374633ddacf1a0e5152cc6160d65872a4bd97970f9d0af61fa1aaeccb9db32b5a6b45b98e9e2c5ba70d',
    strftime('%s', 'now'),
    strftime('%s', 'now')
  ),
  (
    'seed-acct-biz-0-0000-0000-000000000004',
    'seed-user-biz-0-0000-0000-000000000004',
    'credential',
    'seed-user-biz-0-0000-0000-000000000004',
    'cb5d58f30a47d45847de035b30bc273f:9c0a2ce47413d087b8de912faa71384476df1cdcb3bce810c6811d66ffb66c31c81c2b8002f9d14c17163489d76fce9ea82f6912609b7a92c0c1e68b6a7b5046',
    strftime('%s', 'now'),
    strftime('%s', 'now')
  ),
  (
    'seed-acct-agc-0-0000-0000-000000000005',
    'seed-user-agc-0-0000-0000-000000000005',
    'credential',
    'seed-user-agc-0-0000-0000-000000000005',
    'f873d53558e718e3d765d8a1a42448a5:7c113ca4e0908e84fe9b09c62e8b1a16e6009baaa8a913b5cb97f27d0b1c718c8146e8eba9882df91acc11912896ca0556f2a2cb37736bc37af602788c65c150',
    strftime('%s', 'now'),
    strftime('%s', 'now')
  );

-- ─── Subscriptions ────────────────────────────────────────────────────────────
INSERT OR IGNORE INTO subscriptions (id, user_id, stripe_customer_id, plan, status, credit_balance, created_at, updated_at)
VALUES
  ('seed-sub-admin-00000-0000-000000000001', 'seed-user-admin-0000-0000-000000000001', 'cus_local_seed_admin', 'professional', 'active',  600, strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-sub-basic-00000-0000-000000000002', 'seed-user-basic-0000-0000-000000000002', 'cus_local_seed_user',  'free',         'active',   50, strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-sub-pro-000-0000-0000-000000000003', 'seed-user-pro-00-0000-0000-000000000003', 'cus_local_seed_pro', 'starter',      'active',  200, strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-sub-biz-0-0000-0000-000000000004', 'seed-user-biz-0-0000-0000-000000000004', 'cus_local_seed_biz',   'business',     'active', 1500, strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-sub-agc-0-0000-0000-000000000005', 'seed-user-agc-0-0000-0000-000000000005', 'cus_local_seed_agc',   'agency',       'active', 4000, strftime('%s', 'now'), strftime('%s', 'now'));

-- ─── Notification settings (all defaults — receive everything) ────────────────
INSERT OR IGNORE INTO user_notification_settings
  (user_id, notify_payment_receipt, notify_invoice, notify_nfse_issued, notify_low_balance, notify_subscription_changed, created_at, updated_at)
VALUES
  ('seed-user-admin-0000-0000-000000000001', 1, 1, 1, 1, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-user-basic-0000-0000-000000000002', 1, 1, 1, 1, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-user-pro-00-0000-0000-000000000003', 1, 1, 0, 1, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-user-biz-0-0000-0000-000000000004', 1, 1, 1, 1, 1, strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-user-agc-0-0000-0000-000000000005', 1, 1, 1, 1, 1, strftime('%s', 'now'), strftime('%s', 'now'));

-- ─── API keys (prefix/hash only; secrets are never stored) ────────────────────
INSERT OR IGNORE INTO api_keys
  (id, user_id, name, key_prefix, key_hash, created_at, last_used_at)
VALUES
  ('seed-key-admin-prod-0000000000001', 'seed-user-admin-0000-0000-000000000001', 'Production Backend', 'cfbp_live_admin_', '1111111111111111111111111111111111111111111111111111111111111111', strftime('%s', 'now', '-9 days'), strftime('%s', 'now', '-2 hours')),
  ('seed-key-admin-ci-00000000000002', 'seed-user-admin-0000-0000-000000000001', 'CI Deployments',      'cfbp_live_ci_000', '2222222222222222222222222222222222222222222222222222222222222222', strftime('%s', 'now', '-6 days'), strftime('%s', 'now', '-1 day')),
  ('seed-key-user-web-00000000000003', 'seed-user-basic-0000-0000-000000000002', 'Website Widget',      'cfbp_live_web_00', '3333333333333333333333333333333333333333333333333333333333333333', strftime('%s', 'now', '-5 days'), NULL),
  ('seed-key-pro-sync-00000000000004', 'seed-user-pro-00-0000-0000-000000000003', 'Content Sync',       'cfbp_live_sync_0', '4444444444444444444444444444444444444444444444444444444444444444', strftime('%s', 'now', '-4 days'), strftime('%s', 'now', '-6 hours')),
  ('seed-key-biz-api-00000000000005', 'seed-user-biz-0-0000-0000-000000000004', 'Business API',         'cfbp_live_biz_00', '5555555555555555555555555555555555555555555555555555555555555555', strftime('%s', 'now', '-3 days'), strftime('%s', 'now', '-30 minutes'));

-- ─── Credit packages ──────────────────────────────────────────────────────────
INSERT OR IGNORE INTO credit_packages (id, name, credits, price_in_cents, is_active, display_order, created_at)
VALUES
  ('pkg-100',  '100 Credits',  100,   990, 1, 1, strftime('%s', 'now')),
  ('pkg-500',  '500 Credits',  500,  3990, 1, 2, strftime('%s', 'now')),
  ('pkg-1000', '1000 Credits', 1000, 6990, 1, 3, strftime('%s', 'now'));

-- ─── Sample invoices (paid) ───────────────────────────────────────────────────
INSERT OR IGNORE INTO invoices
  (id, user_id, number, status, currency, amount_subtotal, amount_tax, amount_total, customer_name, customer_email, issued_at, paid_at, created_at, updated_at)
VALUES
  ('seed-inv-001', 'seed-user-admin-0000-0000-000000000001', 'INV-0001', 'paid', 'BRL', 12900, 0, 12900, 'Acme Corp',    'billing@acme.com',  strftime('%s', 'now'), strftime('%s', 'now'), strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-inv-002', 'seed-user-admin-0000-0000-000000000001', 'INV-0002', 'paid', 'BRL',  4990, 0,  4990, 'Widget Co',    'pay@widget.co',     strftime('%s', 'now'), strftime('%s', 'now'), strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-inv-003', 'seed-user-pro-00-0000-0000-000000000003', 'INV-0003', 'issued', 'BRL', 9900, 0, 9900, 'Client Inc',  'invoice@client.com', strftime('%s', 'now'), NULL,                  strftime('%s', 'now'), strftime('%s', 'now'));

INSERT OR IGNORE INTO invoice_items (id, invoice_id, description, quantity, unit_amount, total, created_at)
VALUES
  ('seed-item-001a', 'seed-inv-001', 'Professional Plan — Monthly', 1, 12900, 12900, strftime('%s', 'now')),
  ('seed-item-002a', 'seed-inv-002', 'Starter Plan — Monthly',      1,  4990,  4990, strftime('%s', 'now')),
  ('seed-item-003a', 'seed-inv-003', 'Starter Plan — Monthly',      1,  9900,  9900, strftime('%s', 'now'));

-- ─── Credit transactions ──────────────────────────────────────────────────────
INSERT OR IGNORE INTO credit_transactions (id, user_id, amount, type, description, balance_after, created_at)
VALUES
  ('seed-tx-001', 'seed-user-admin-0000-0000-000000000001',  600, 'subscription_grant', 'Professional plan monthly credits', 600, strftime('%s', 'now', '-7 days')),
  ('seed-tx-002', 'seed-user-basic-0000-0000-000000000002',   50, 'bonus',              'Welcome bonus credits',              50, strftime('%s', 'now', '-5 days')),
  ('seed-tx-003', 'seed-user-pro-00-0000-0000-000000000003', 200, 'subscription_grant', 'Starter plan monthly credits',      200, strftime('%s', 'now', '-4 days'));

-- ─── Referral codes ───────────────────────────────────────────────────────────
INSERT OR IGNORE INTO referral_codes (id, user_id, code, created_at, updated_at)
VALUES
  ('seed-refcode-admin', 'seed-user-admin-0000-0000-000000000001', 'ADMINREF', strftime('%s', 'now'), strftime('%s', 'now')),
  ('seed-refcode-basic', 'seed-user-basic-0000-0000-000000000002', 'USERREF1', strftime('%s', 'now'), strftime('%s', 'now'));
