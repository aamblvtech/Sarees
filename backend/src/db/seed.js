import bcrypt from 'bcryptjs';
import { query, pool, syncPgMemSequences } from '../config/db.js';
import { sampleCategories, sampleProducts } from '../data/sampleProducts.js';

export async function runSeed() {
  console.log('[Seed] Seeding VASTRA database with admin, categories, and luxury collection...');

  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    // 1. Seed Default Admin Account (Bcrypt hashed)
    const adminEmail = process.env.ADMIN_EMAIL || 'admin@vastra.com';
    const adminPassword = process.env.ADMIN_PASSWORD || 'AdminPassword2026!';
    const passwordHash = await bcrypt.hash(adminPassword, 10);

    await client.query(
      `INSERT INTO admins (email, password_hash, name, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO UPDATE
       SET password_hash = EXCLUDED.password_hash, name = EXCLUDED.name`,
      [adminEmail, passwordHash, 'VASTRA Atelier Administrator', 'superadmin']
    );

    // Also ensure admin@vestra.com exists for backwards compatibility
    await client.query(
      `INSERT INTO admins (email, password_hash, name, role)
       VALUES ($1, $2, $3, $4)
       ON CONFLICT (email) DO NOTHING`,
      ['admin@vestra.com', passwordHash, 'VASTRA Atelier Administrator (Legacy)', 'superadmin']
    );
    console.log(`[Seed] Seeded admin user: ${adminEmail} and admin@vestra.com (password: ${adminPassword})`);

    // 2. Seed Categories
    const categoryMap = new Map();
    for (const cat of sampleCategories) {
      const catResult = await client.query(
        `INSERT INTO categories (name, slug, description, image_url)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT (slug) DO UPDATE
         SET name = EXCLUDED.name, description = EXCLUDED.description, image_url = EXCLUDED.image_url
         RETURNING id, slug`,
        [cat.name, cat.slug, cat.description, cat.imageUrl]
      );
      categoryMap.set(cat.slug, catResult.rows[0].id);
    }
    console.log(`[Seed] Seeded ${categoryMap.size} apparel categories.`);

    // 3. Seed Products
    for (const prod of sampleProducts) {
      const catSlug = sampleCategories.find((c) => c.id === prod.categoryId)?.slug;
      const categoryId = categoryMap.get(catSlug) || null;

      const prodResult = await client.query(
        `INSERT INTO products (
           id, sku, name, slug, brand, category_id, subcategory, gender, garment_type,
           tryon_compatibility, stock_status, price, original_price, currency,
           description, material, fit, care_instructions, sizes,
           primary_image_url, tryon_image_url, is_sample, is_featured, is_active,
           color, needs_admin_review, discount_percent, image_width, image_height, approval_status,
           image_status, permission_status, original_image_url, enhanced_image_url,
           enhanced_width, enhanced_height, enhancement_method, on_model
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31, $32, $33, $34, $35, $36, $37, $38)
         ON CONFLICT (id) DO NOTHING
         RETURNING id, sku`,
        [
          prod.id,
          prod.sku,
          prod.name,
          prod.slug,
          prod.brand || 'VASTRA',
          categoryId,
          prod.subcategory || 'sarees',
          prod.gender || 'women',
          prod.garmentType || 'upper_body',
          prod.tryonCompatibility || 'supported',
          prod.stockStatus || 'in_stock',
          prod.price,
          prod.originalPrice || null,
          prod.currency || 'USD',
          prod.description,
          prod.material,
          prod.fit,
          prod.careInstructions,
          JSON.stringify(prod.sizes || ['XS', 'S', 'M', 'L', 'XL']),
          prod.primaryImage,
          prod.tryonOverlayImage || prod.primaryImage,
          false,
          prod.isFeatured || false,
          prod.isActive ?? true,
          prod.color || null,
          prod.needsAdminReview || false,
          prod.discountPercent || null,
          prod.imageWidth || null,
          prod.imageHeight || null,
          prod.approvalStatus || (prod.tryonCompatibility === 'supported' ? 'AI_READY' : 'APPROVED'),
          prod.imageStatus || (prod.imageWidth && prod.imageHeight && prod.imageWidth >= 250 && prod.imageHeight >= 250 ? 'IMAGE_VALID' : 'IMAGE_LOW_RESOLUTION'),
          prod.permissionStatus || 'authorized',
          prod.originalImageUrl || prod.original_image_url || prod.primaryImage,
          prod.enhancedImageUrl || prod.enhanced_image_url || null,
          prod.enhancedWidth || prod.enhanced_width || null,
          prod.enhancedHeight || prod.enhanced_height || null,
          prod.enhancementMethod || prod.enhancement_method || null,
          prod.onModel !== undefined ? Boolean(prod.onModel) : true
        ]
      );

      const productId = prodResult.rows[0]?.id || prod.id;

      // Seed Product Images
      await client.query('DELETE FROM product_images WHERE product_id = $1', [productId]);
      let sortOrder = 0;
      for (const imgUrl of prod.images || [prod.primaryImage]) {
        await client.query(
          `INSERT INTO product_images (product_id, image_url, alt_text, is_primary, sort_order)
           VALUES ($1, $2, $3, $4, $5)`,
          [
            productId,
            imgUrl,
            `${prod.name} Luxury View ${sortOrder + 1}`,
            sortOrder === 0,
            sortOrder
          ]
        );
        sortOrder++;
      }
    }


    await client.query('COMMIT');
    syncPgMemSequences();
    console.log(`[Seed] Seeded ${sampleProducts.length} luxury garments into database.`);
    return { success: true };
  } catch (err) {
    await client.query('ROLLBACK');
    console.error('[Seed Error]:', err.message);
    throw err;
  } finally {
    client.release();
  }
}

// CLI execution: node src/db/seed.js
if (process.argv[1] && process.argv[1].endsWith('seed.js')) {
  runSeed()
    .then(() => {
      console.log('[Seed] Finished. Exiting.');
      process.exit(0);
    })
    .catch((err) => {
      console.error('[Seed Failed]:', err);
      process.exit(1);
    });
}
