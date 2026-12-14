-- ==============================================================================
-- Migration 014: Add Designer Saree Blouses (IDs 110-112) & Kanjivaram Sarees (IDs 113-115)
-- Supports pairing 1 Designer Blouse + 1 Saree together in combined Virtual Try-On
-- ==============================================================================

-- 1. Add Saree Blouses Category (ID 13)
INSERT INTO categories (id, name, slug, description, image_url)
VALUES (
  13,
  'Saree Blouses',
  'blouses',
  'Hand-embroidered maggam, zardozi, and designer silk saree blouses tailored for saree pairing.',
  '/uploads/catalogue_sarees/blouse_110_rani_radhakrishna_maggam.jpg'
)
ON CONFLICT (id) DO NOTHING;

-- 2. Insert 3 Designer Blouses (IDs 110-112)
INSERT INTO products (
  id, sku, name, slug, brand, category_id, subcategory, gender, garment_type,
  tryon_compatibility, stock_status, price, original_price, currency,
  description, material, fit, care_instructions, sizes, primary_image_url,
  tryon_image_url, is_sample, is_featured, is_active, color, discount_percent,
  approval_status, image_status, image_width, image_height, on_model, source
) VALUES
(
  110,
  'VES-BLS-110',
  'Rani Pink Radha-Krishna Maggam Embroidered Silk Blouse',
  'rani-pink-radha-krishna-maggam-silk-blouse',
  'VASTRA Atelier',
  13,
  'designer_blouses',
  'women',
  'upper_body',
  'supported',
  'in_stock',
  480.00,
  580.00,
  'INR',
  'Rani magenta raw silk designer saree blouse featuring intricate Radha-Krishna hand embroidery, floral zardozi vine elbow sleeves, and pearl-beaded scalloped neckline and sleeve hems.',
  '100% Pure Raw Silk with Handcrafted Maggam, Zardozi & Pearl Work',
  'Tailored elbow-sleeve saree blouse with sculpted bridal embroidery',
  'Specialist dry clean only.',
  '["XS", "S", "M", "L", "XL"]'::jsonb,
  '/uploads/catalogue_sarees/blouse_110_rani_radhakrishna_maggam.jpg',
  '/uploads/catalogue_sarees/blouse_110_rani_radhakrishna_maggam.jpg',
  true, true, true, 'Rani Magenta Pink & Antique Gold', 17.00, 'AI_READY', 'IMAGE_VALID', 1024, 1538, FALSE, 'atelier'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO products (
  id, sku, name, slug, brand, category_id, subcategory, gender, garment_type,
  tryon_compatibility, stock_status, price, original_price, currency,
  description, material, fit, care_instructions, sizes, primary_image_url,
  tryon_image_url, is_sample, is_featured, is_active, color, discount_percent,
  approval_status, image_status, image_width, image_height, on_model, source
) VALUES
(
  111,
  'VES-BLS-111',
  'Royal Plum Floral Maggam Zardozi Silk Blouse',
  'royal-plum-floral-maggam-zardozi-silk-blouse',
  'VASTRA Atelier',
  13,
  'designer_blouses',
  'women',
  'upper_body',
  'supported',
  'in_stock',
  440.00,
  520.00,
  'INR',
  'Deep royal purple silk saree blouse richly embellished with pink-and-gold floral maggam embroidery across both elbow sleeves, scalloped sweetheart neckline, and embroidered waist hem.',
  '100% Pure Silk with Resham, Cutdana & Gold Zardozi Embroidery',
  'Tailored elbow-sleeve saree blouse with dori tie back',
  'Specialist dry clean only.',
  '["XS", "S", "M", "L", "XL"]'::jsonb,
  '/uploads/catalogue_sarees/blouse_111_purple_floral_maggam.jpg',
  '/uploads/catalogue_sarees/blouse_111_purple_floral_maggam.jpg',
  true, true, true, 'Royal Plum Purple & Gold Rose', 15.00, 'AI_READY', 'IMAGE_VALID', 1024, 1280, FALSE, 'atelier'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO products (
  id, sku, name, slug, brand, category_id, subcategory, gender, garment_type,
  tryon_compatibility, stock_status, price, original_price, currency,
  description, material, fit, care_instructions, sizes, primary_image_url,
  tryon_image_url, is_sample, is_featured, is_active, color, discount_percent,
  approval_status, image_status, image_width, image_height, on_model, source
) VALUES
(
  112,
  'VES-BLS-112',
  'Cobalt Blue Zari Buti & Lilac Scallop Net Blouse',
  'cobalt-blue-zari-buti-lilac-scallop-net-blouse',
  'VASTRA Atelier',
  13,
  'designer_blouses',
  'women',
  'upper_body',
  'supported',
  'in_stock',
  410.00,
  490.00,
  'INR',
  'Royal cobalt blue silk blouse woven with fine gold zari butis, framed with sheer lilac-pink scalloped net trim, floral zardozi border work along neckline and sleeves, and keyhole back.',
  'Banarasi Silk Zari Brocade with Scalloped Organza Net Trim',
  'Tailored elbow-sleeve designer blouse with sheer scalloped cuffs',
  'Specialist dry clean only.',
  '["XS", "S", "M", "L", "XL"]'::jsonb,
  '/uploads/catalogue_sarees/blouse_112_cobalt_scallop_net.jpg',
  '/uploads/catalogue_sarees/blouse_112_cobalt_scallop_net.jpg',
  true, true, true, 'Royal Cobalt Blue & Lilac Gold', 16.00, 'AI_READY', 'IMAGE_VALID', 1024, 1121, FALSE, 'atelier'
)
ON CONFLICT (id) DO NOTHING;

-- 3. Insert 3 Kanjivaram Silk Sarees (IDs 113-115)
INSERT INTO products (
  id, sku, name, slug, brand, category_id, subcategory, gender, garment_type,
  tryon_compatibility, stock_status, price, original_price, currency,
  description, material, fit, care_instructions, sizes, primary_image_url,
  tryon_image_url, is_sample, is_featured, is_active, color, discount_percent,
  approval_status, image_status, image_width, image_height, on_model, source
) VALUES
(
  113,
  'VES-SAR-113',
  'Rani Magenta Gold Zari Temple Border Kanjivaram Saree',
  'rani-magenta-gold-zari-temple-kanjivaram-saree',
  'VASTRA Heritage',
  1,
  'kanjivaram_sarees',
  'women',
  'saree',
  'supported',
  'in_stock',
  2150.00,
  2550.00,
  'INR',
  'Rani magenta pure Kanjivaram silk saree woven with intricate tone-on-tone paisley floral brocade, wide antique gold zari temple-peacock woven border, and tassel-finished pallu.',
  '100% Pure Kanjivaram Mulberry Silk & Antique Gold Zari',
  'Classic 6-yard unstitched handloom drape ideal for embroidered bridal blouses',
  'Specialist dry clean only.',
  '["Free Size (6 Yards)"]'::jsonb,
  '/uploads/catalogue_sarees/saree_113_rani_magenta_kanjivaram.jpg',
  '/uploads/catalogue_sarees/saree_113_rani_magenta_kanjivaram.jpg',
  true, true, true, 'Rani Magenta & Antique Gold', 16.00, 'AI_READY', 'IMAGE_VALID', 1024, 1365, FALSE, 'atelier'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO products (
  id, sku, name, slug, brand, category_id, subcategory, gender, garment_type,
  tryon_compatibility, stock_status, price, original_price, currency,
  description, material, fit, care_instructions, sizes, primary_image_url,
  tryon_image_url, is_sample, is_featured, is_active, color, discount_percent,
  approval_status, image_status, image_width, image_height, on_model, source
) VALUES
(
  114,
  'VES-SAR-114',
  'Royal Cobalt Blue & Peacock Teal Zari Kanjivaram Saree',
  'royal-cobalt-blue-peacock-teal-zari-kanjivaram-saree',
  'VASTRA Heritage',
  1,
  'kanjivaram_sarees',
  'women',
  'saree',
  'supported',
  'in_stock',
  2250.00,
  2650.00,
  'INR',
  'Royal cobalt blue Kanjivaram silk saree woven with dense silver-gold floral jaal brocade and a contrasting peacock-teal paisley zari korvai border and rich pallu.',
  '100% Pure Kanjivaram Mulberry Silk & Silver-Gold Zari',
  'Classic 6-yard unstitched handloom drape with contrast teal pallu',
  'Specialist dry clean only.',
  '["Free Size (6 Yards)"]'::jsonb,
  '/uploads/catalogue_sarees/saree_114_cobalt_teal_kanjivaram.jpg',
  '/uploads/catalogue_sarees/saree_114_cobalt_teal_kanjivaram.jpg',
  true, true, true, 'Royal Cobalt Blue & Peacock Teal', 15.00, 'AI_READY', 'IMAGE_VALID', 1024, 1365, FALSE, 'atelier'
)
ON CONFLICT (id) DO NOTHING;

INSERT INTO products (
  id, sku, name, slug, brand, category_id, subcategory, gender, garment_type,
  tryon_compatibility, stock_status, price, original_price, currency,
  description, material, fit, care_instructions, sizes, primary_image_url,
  tryon_image_url, is_sample, is_featured, is_active, color, discount_percent,
  approval_status, image_status, image_width, image_height, on_model, source
) VALUES
(
  115,
  'VES-SAR-115',
  'Lavender Lilac & Deep Plum Silver Zari Kanjivaram Saree',
  'lavender-lilac-deep-plum-silver-zari-kanjivaram-saree',
  'VASTRA Heritage',
  1,
  'kanjivaram_sarees',
  'women',
  'saree',
  'supported',
  'in_stock',
  2300.00,
  2700.00,
  'INR',
  'Lavender-lilac brocade Kanjivaram silk saree adorned with delicate silver floral motifs and paired with a deep plum border woven with silver zari birds and floral vines.',
  '100% Pure Kanjivaram Tissue Silk & Silver Zari',
  'Classic 6-yard unstitched handloom drape with deep plum zari border',
  'Specialist dry clean only.',
  '["Free Size (6 Yards)"]'::jsonb,
  '/uploads/catalogue_sarees/saree_115_lavender_plum_kanjivaram.jpg',
  '/uploads/catalogue_sarees/saree_115_lavender_plum_kanjivaram.jpg',
  true, true, true, 'Lavender Lilac & Deep Plum', 15.00, 'AI_READY', 'IMAGE_VALID', 1024, 1365, FALSE, 'atelier'
)
ON CONFLICT (id) DO NOTHING;

-- 4. Insert product_images rows for IDs 110-115 (idempotent for both PostgreSQL and pg-mem)
DELETE FROM product_images WHERE product_id >= 110 AND product_id <= 115;

INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
SELECT id, primary_image_url, name || ' Primary View', TRUE, 0
FROM products
WHERE id >= 110 AND id <= 115;
