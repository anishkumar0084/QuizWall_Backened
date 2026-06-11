-- Payment providers (admin-controlled) + orders

ALTER TABLE app_remote_config
  ADD COLUMN IF NOT EXISTS razorpay_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS razorpay_key_id TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS razorpay_key_secret TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS razorpay_webhook_secret TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS checkout_base_url TEXT NOT NULL DEFAULT '',
  ADD COLUMN IF NOT EXISTS google_play_iap_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS apple_iap_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS payments_test_mode BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS gem_packs_json JSONB NOT NULL DEFAULT '[
    {"id":"gems_80","gems":80,"priceInr":49,"label":"80 Gems"},
    {"id":"gems_500","gems":500,"priceInr":249,"label":"500 Gems"},
    {"id":"gems_1200","gems":1200,"priceInr":499,"label":"1200 Gems"}
  ]'::jsonb,
  ADD COLUMN IF NOT EXISTS subscription_plans_json JSONB NOT NULL DEFAULT '[
    {"id":"premium_monthly","name":"Premium","priceInr":99,"durationDays":30,"planType":"premium"},
    {"id":"pro_monthly","name":"Pro","priceInr":199,"durationDays":30,"planType":"pro"}
  ]'::jsonb;

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS is_premium BOOLEAN NOT NULL DEFAULT FALSE,
  ADD COLUMN IF NOT EXISTS premium_plan VARCHAR(32),
  ADD COLUMN IF NOT EXISTS premium_until TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS payment_orders (
  id UUID PRIMARY KEY DEFAULT uuid_generate_v4(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  product_type VARCHAR(20) NOT NULL CHECK (product_type IN ('gem_pack', 'subscription')),
  product_id VARCHAR(64) NOT NULL,
  amount_paise INTEGER NOT NULL CHECK (amount_paise > 0),
  currency VARCHAR(3) NOT NULL DEFAULT 'INR',
  razorpay_order_id VARCHAR(100),
  status VARCHAR(20) NOT NULL DEFAULT 'created' CHECK (status IN ('created', 'paid', 'failed')),
  gems_granted INTEGER NOT NULL DEFAULT 0,
  premium_plan VARCHAR(32),
  premium_until TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_payment_orders_user ON payment_orders (user_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_payment_orders_razorpay ON payment_orders (razorpay_order_id) WHERE razorpay_order_id IS NOT NULL;
