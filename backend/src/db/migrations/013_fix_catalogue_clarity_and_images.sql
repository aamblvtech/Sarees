-- ==============================================================================
-- Migration 013: Fix Catalogue Clarity, on_model Segmentation & Image Quality
-- 1. Adds `on_model` column to `products` so Genlook uses human-garment
--    segmentation (`on_model='true'`) for model-worn sarees & garments and
--    flat-lay mode (`on_model='false'`) only for product-only/flat-lay shots.
-- 2. Syncs clean descriptions, colors, and high-res image URLs for products
--    seeded by prior migrations (IDs 41-47, 93-109).
-- ==============================================================================

ALTER TABLE products ADD COLUMN IF NOT EXISTS on_model BOOLEAN DEFAULT TRUE;

-- Flat-lay / product-only / mannequin-free items get on_model = FALSE
UPDATE products SET on_model = FALSE WHERE id IN (9, 28, 45, 71, 80, 81, 108, 109);

-- Model-worn garments (including sarees on models) get on_model = TRUE
UPDATE products SET on_model = TRUE WHERE id NOT IN (9, 28, 45, 71, 80, 81, 108, 109);

-- Align imported studio sarees (41-45, 47) descriptions & colors with actual images
UPDATE products SET
  color = 'Deep Plum Purple & Gold',
  description = 'Deep plum purple pure silk saree featuring an intricate antique gold brocade border and a tailored black velvet blouse.',
  on_model = TRUE
WHERE id = 41;

UPDATE products SET
  color = 'Crimson Coral & Pink Gold',
  description = 'Crimson-coral and magenta silk saree woven with fine gold zari dots, temple zari border, and magenta puff-sleeve blouse.',
  on_model = TRUE
WHERE id = 42;

UPDATE products SET
  color = 'Vermilion Red & Gold Zari',
  description = 'Vermilion red traditional silk saree finished with an ornate antique gold zari border and matching tailored blouse.',
  on_model = TRUE
WHERE id = 43;

UPDATE products SET
  color = 'Ice Blue & Silver Chikankari',
  description = 'Ice-blue hand-embroidered chikankari festive ensemble with fine silver gota border and sheer gossamer drape.',
  on_model = TRUE
WHERE id = 44;

UPDATE products SET
  color = 'Crimson Red & Gold Zari',
  description = 'Crimson red handloom Maheshwari silk saree featuring woven geometric star motifs and a broad antique gold zari border.',
  on_model = FALSE
WHERE id = 45;

UPDATE products SET
  color = 'Charcoal Black & Silver Gold',
  description = 'Charcoal black sheer organza tissue saree accented with metallic gold-silver brocade border and velvet blouse.',
  on_model = TRUE
WHERE id = 47;

-- Align Migration 012 items (93-109) to high-clarity image settings & matching metadata
UPDATE products SET
  color = 'Crimson Coral & Pink Gold',
  description = 'Crimson-coral and magenta pure mulberry silk saree woven with fine gold zari buti dots and temple zari border, paired with a puff-sleeve blouse.',
  primary_image_url = 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&w=1600&q=95',
  tryon_image_url = 'https://images.unsplash.com/photo-1617627143750-d86bc21e42bb?auto=format&fit=crop&w=1600&q=95',
  on_model = TRUE
WHERE id = 93;

UPDATE products SET on_model = TRUE WHERE id BETWEEN 94 AND 107;
