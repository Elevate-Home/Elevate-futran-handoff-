-- 020_seed_products_coupons.sql
-- Phase 3 seed: import the six mockProducts + four mockCoupons that the
-- app has shipped with from day one. Running this makes the customer
-- Store and Coupons pages render identical content to their mock-data
-- behavior once the client wiring (Checkpoint 3) reads from Supabase.
--
-- ON CONFLICT DO NOTHING everywhere so re-running is a no-op for any
-- row the admin has since edited in the UI.

-- ---------------------------------------------------------------------------
-- Products (mirrors lib/mock-data.ts mockProducts)
-- ---------------------------------------------------------------------------
INSERT INTO public.products (
  slug, name, short_description,
  price_cents, category, image_url,
  is_premium, is_active, display_order, inventory_count
)
VALUES
  (
    'merv-13-20x25x4',
    'MERV 13 Pleated Filter 20x25x4"',
    'High-efficiency pleated air filter. Captures 98% of airborne particles.',
    2499, 'filter', '/products/filter-merv13.jpg',
    FALSE, TRUE, 10, 100
  ),
  (
    'merv-16-20x25x4',
    'MERV 16 Hospital Grade Filter 20x25x4"',
    'Medical-grade filtration for maximum IAQ protection.',
    4499, 'filter', '/products/filter-merv16.jpg',
    FALSE, TRUE, 20, 50
  ),
  (
    'elevate-uvc-system',
    'Elevate UV-C Air Purification System',
    'Whole-home UV-C germicidal system. Kills 99.9% of airborne pathogens.',
    89999, 'uv-light', '/products/uv-purifier.jpg',
    TRUE, TRUE, 30, 10
  ),
  (
    'smart-humidifier',
    'Smart Whole-Home Humidifier',
    'Automated humidity control integrated with your Elevate system.',
    64999, 'humidifier', '/products/humidifier.jpg',
    TRUE, TRUE, 40, 8
  ),
  (
    'iaq-sensor-pack',
    'IAQ Monitoring Sensor Pack',
    'Additional room sensors for complete home air quality mapping.',
    14999, 'monitor', '/products/iaq-sensors.jpg',
    TRUE, TRUE, 50, 25
  ),
  (
    'hepa-portable-purifier',
    'HEPA Portable Air Purifier',
    'Room-sized HEPA purifier for targeted air cleaning.',
    29999, 'purifier', '/products/hepa-purifier.jpg',
    FALSE, TRUE, 60, 30
  )
ON CONFLICT (slug) DO NOTHING;

-- ---------------------------------------------------------------------------
-- Coupons (mirrors lib/mock-data.ts mockCoupons)
-- ---------------------------------------------------------------------------
-- discount_value encoding:
--   SPRING2026     flat $49       -> type 'flat',  value 4900
--   WELCOME15      15%            -> type 'percent', value 1500 (basis pts)
--   VIP-DIAG       free diagnostic -> type 'free_service'
--   MEMBER20IAQ    20% on IAQ     -> type 'percent', value 2000
INSERT INTO public.coupons (
  code, title, description, discount_type, discount_value,
  discount_display_text, expires_at, is_exclusive, is_active
)
VALUES
  (
    'SPRING2026',
    'Spring Tune-Up Special',
    'Complete AC tune-up and inspection.',
    'flat', 4900,
    '$49 (Reg. $129)',
    '2026-05-31T23:59:59Z'::timestamptz,
    FALSE, TRUE
  ),
  (
    'WELCOME15',
    'New Customer Discount',
    'First-time service call discount.',
    'percent', 1500,
    '15% Off',
    '2026-12-31T23:59:59Z'::timestamptz,
    FALSE, TRUE
  ),
  (
    'VIP-DIAG',
    'VIP Member: Free Diagnostic',
    'Free complete system diagnostic for subscribers.',
    'free_service', 0,
    'FREE ($199 value)',
    '2026-06-30T23:59:59Z'::timestamptz,
    TRUE, TRUE
  ),
  (
    'MEMBER20IAQ',
    'Member: 20% Off IAQ Products',
    'Exclusive subscriber discount on all IAQ products.',
    'percent', 2000,
    '20% Off',
    '2026-12-31T23:59:59Z'::timestamptz,
    TRUE, TRUE
  )
ON CONFLICT (code) DO NOTHING;

-- Target MEMBER20IAQ at the IAQ category only (not service). The other
-- three are category-agnostic ('all') which is the default.
UPDATE public.coupons
  SET applies_to = 'categories',
      category_filters = ARRAY['filter','purifier','humidifier','monitor','uv-light']
  WHERE code = 'MEMBER20IAQ';
