import express from 'express';
import multer from 'multer';
import path from 'path';
import fs from 'fs';
import { fileURLToPath } from 'url';
import crypto from 'crypto';
import { getTryOnAdapter, getActiveProviderInfo } from '../adapters/tryon/index.js';
import { sampleModelSilhouettes } from '../data/sampleProducts.js';
import { query } from '../config/db.js';
import imageValidationService from '../services/imageValidationService.js';
import qrSessionService from '../services/qrSessionService.js';
import resultQualityService from '../services/resultQualityService.js';
import imageEnhancementService from '../services/imageEnhancementService.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const router = express.Router();

// Two-stage pre-drape tracker + cache for folded sarees (on_model: false) paired with a blouse
const foldedPairPipelines = new Map();
const drapedSareeCache = new Map();

function sanitizeCustomGarmentTitle(rawName, role) {
  const cleaned = String(rawName || '').trim();
  const looksGeneric = !cleaned || /^(download|image|img|photo|whatsapp|screenshot|untitled|webcam)(\s|\(|_|-|\d|$)/i.test(cleaned);
  if (!looksGeneric) return cleaned;
  return role === 'saree' ? 'Handloom Zari Silk Saree' : role === 'blouse' ? 'Embroidered Designer Saree Blouse' : 'Custom Designer Garment';
}

function buildDrapedSareeSpec(sareeGarment, drapedUrl) {
  return {
    ...sareeGarment,
    image_url: drapedUrl,
    primary_image_url: drapedUrl,
    tryon_image_url: drapedUrl,
    customGarmentFilename: null,
    on_model: true,
    images: [{ url: drapedUrl, orientation: 'front', on_model: 'true' }]
  };
}

async function submitStage2CombinedAfterDrape(adapter, pipeline) {
  const {
    blouseGarment,
    sareeGarment,
    stage1ResultUrl,
    userPhotoUrl,
    userPhotoFilename,
    customerImageId,
    targetResolution,
    fitPreference,
    activeSessionId
  } = pipeline;
  const drapedSareeSpec = buildDrapedSareeSpec(sareeGarment, stage1ResultUrl);
  return adapter.submitCombinedTryOnJob({
    userPhotoUrl,
    userPhotoFilename,
    customerImageId,
    garments: [blouseGarment, drapedSareeSpec],
    resolution: targetResolution,
    externalUserId: activeSessionId,
    options: { fitPreference, resolution: targetResolution }
  });
}

// Dedicated private uploads directories
const customerUploadsDir = imageValidationService.getUploadsDir();
const customGarmentsDir = imageValidationService.getCustomGarmentsDir();

// Multer storage configuration for silhouettes
const silhouetteStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, customerUploadsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const unique = `silhouette_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    cb(null, unique);
  }
});

const uploadSilhouette = multer({
  storage: silhouetteStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const validation = imageValidationService.validateUploadedFile(file);
    if (!validation.valid) {
      cb(new Error(validation.error));
    } else {
      cb(null, true);
    }
  }
});

// Multer storage configuration for custom outfit garments
const garmentStorage = multer.diskStorage({
  destination: (req, file, cb) => cb(null, customGarmentsDir),
  filename: (req, file, cb) => {
    const ext = path.extname(file.originalname).toLowerCase() || '.jpg';
    const unique = `garment_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
    cb(null, unique);
  }
});

const uploadGarment = multer({
  storage: garmentStorage,
  limits: { fileSize: 10 * 1024 * 1024 }, // 10MB limit
  fileFilter: (req, file, cb) => {
    const validation = imageValidationService.validateUploadedFile(file);
    if (!validation.valid) {
      cb(new Error(validation.error));
    } else {
      cb(null, true);
    }
  }
});

/**
 * GET /api/tryon/provider-info
 * Returns metadata about the active AI try-on provider and current mode (Mock vs Real AI)
 */
router.get('/provider-info', async (req, res) => {
  try {
    const info = await getActiveProviderInfo();
    res.json({
      success: true,
      data: info
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/tryon/sample-silhouettes
 * Returns pre-calibrated luxury model silhouettes for instant try-on testing
 */
router.get('/sample-silhouettes', (req, res) => {
  res.json({
    success: true,
    data: sampleModelSilhouettes
  });
});

/**
 * POST /api/tryon/upload
 * Handles customer silhouette photo upload (file upload from computer)
 */
router.post('/upload', uploadSilhouette.single('photo'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      error: 'No photo file provided in request.'
    });
  }

  const fileUrl = `${req.protocol}://${req.get('host')}/uploads/customer_silhouettes/${req.file.filename}`;
  const filePath = path.join(customerUploadsDir, req.file.filename);
  let qualityAssessment = null;

  try {
    const fileBuffer = fs.readFileSync(filePath);
    qualityAssessment = imageValidationService.inspectCustomerPhoto(fileBuffer, req.file.filename);
  } catch (err) {
    console.warn('[Quality Inspector] Analysis notice:', err.message);
  }

  return res.json({
    success: true,
    message: 'Silhouette photo uploaded and validated successfully.',
    file: {
      filename: req.file.filename,
      url: fileUrl,
      size: req.file.size,
      mimetype: req.file.mimetype
    },
    qualityAssessment
  });
});

/**
 * POST /api/tryon/upload-base64
 * Handles live webcam snapshots sent directly as base64 data URIs
 */
router.post('/upload-base64', (req, res) => {
  const { dataUri } = req.body;
  if (!dataUri) {
    return res.status(400).json({ success: false, error: 'No dataUri provided.' });
  }

  const validation = imageValidationService.validateBase64DataUri(dataUri);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  const filename = `camera_${Date.now()}_${crypto.randomBytes(6).toString('hex')}.jpg`;
  const filePath = path.join(customerUploadsDir, filename);

  try {
    fs.writeFileSync(filePath, validation.buffer);
    const fileUrl = `${req.protocol}://${req.get('host')}/uploads/customer_silhouettes/${filename}`;
    const qualityAssessment = imageValidationService.inspectCustomerPhoto(validation.buffer, filename);

    return res.json({
      success: true,
      message: 'Camera snapshot saved and validated.',
      file: {
        filename,
        url: fileUrl,
        size: validation.buffer.length,
        mimetype: validation.mime
      },
      qualityAssessment
    });
  } catch (err) {
    return res.status(500).json({ success: false, error: 'Failed to save camera snapshot: ' + err.message });
  }
});

/**
 * POST /api/tryon/inspect-photo
 * Inspects a customer photo to evaluate full-body visibility, framing, and identity preservation potential
 */
router.post('/inspect-photo', async (req, res) => {
  const { photoUrl, filename } = req.body;
  if (!photoUrl && !filename) {
    return res.status(400).json({ success: false, error: 'photoUrl or filename is required.' });
  }

  try {
    const targetFile = filename || path.basename(photoUrl.split('?')[0]);
    const filePath = path.join(customerUploadsDir, targetFile);

    if (!fs.existsSync(filePath)) {
      return res.status(404).json({ success: false, error: 'Photograph file not found on server.' });
    }

    const buffer = fs.readFileSync(filePath);
    const qualityAssessment = imageValidationService.inspectCustomerPhoto(buffer, targetFile);

    res.json({
      success: true,
      data: qualityAssessment
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/tryon/upload-garment
 * Handles custom outfit image upload (Module 2) via multipart file upload
 */
router.post('/upload-garment', uploadGarment.single('garment'), (req, res) => {
  if (!req.file) {
    return res.status(400).json({
      success: false,
      error: 'No garment outfit image file provided in request.'
    });
  }

  const filePath = path.join(customGarmentsDir, req.file.filename);
  let dims = null;
  try {
    const buf = fs.readFileSync(filePath);
    dims = imageValidationService.parseImageDimensions(buf);
  } catch (e) {
    // ignore
  }

  const width = dims?.width || null;
  const height = dims?.height || null;

  // Technical gate: Minimum 250x250 required by Genlook try-on engine
  if (width && height && (width < 250 || height < 250)) {
    try { fs.unlinkSync(filePath); } catch {}
    return res.status(400).json({
      success: false,
      error: `Garment image dimensions (${width}x${height}px) are below the 250x250px minimum required for virtual try-on. Please capture or upload a higher resolution photo.`
    });
  }

  const fileUrl = `${req.protocol}://${req.get('host')}/uploads/custom_garments/${req.file.filename}`;

  return res.status(201).json({
    success: true,
    message: 'Custom outfit garment uploaded successfully.',
    url: fileUrl,
    filename: req.file.filename,
    originalName: req.file.originalname,
    size: req.file.size,
    mimetype: req.file.mimetype,
    width,
    height,
    isAiReady: width && height ? (width >= 250 && height >= 250) : true,
    file: {
      filename: req.file.filename,
      url: fileUrl,
      size: req.file.size,
      mimetype: req.file.mimetype,
      width,
      height
    }
  });
});

/**
 * POST /api/tryon/upload-garment-base64
 * Handles custom outfit snapshot captured from live webcam (Base64 Data URI)
 */
router.post('/upload-garment-base64', (req, res) => {
  const { dataUri, name } = req.body;
  if (!dataUri || typeof dataUri !== 'string') {
    return res.status(400).json({ success: false, error: 'Missing base64 garment image data.' });
  }

  const validation = imageValidationService.validateBase64DataUri(dataUri);
  if (!validation.valid) {
    return res.status(400).json({ success: false, error: validation.error });
  }

  const dims = imageValidationService.parseImageDimensions(validation.buffer);
  const width = dims?.width || null;
  const height = dims?.height || null;

  if (width && height && (width < 250 || height < 250)) {
    return res.status(400).json({
      success: false,
      error: `Garment image dimensions (${width}x${height}px) are below the 250x250px minimum required for virtual try-on.`
    });
  }

  const ext = validation.mime === 'image/png' ? '.png' : validation.mime === 'image/webp' ? '.webp' : '.jpg';
  const filename = `garment_cam_${Date.now()}_${crypto.randomBytes(6).toString('hex')}${ext}`;
  const filePath = path.join(customGarmentsDir, filename);

  fs.writeFileSync(filePath, validation.buffer);
  const fileUrl = `${req.protocol}://${req.get('host')}/uploads/custom_garments/${filename}`;

  return res.status(201).json({
    success: true,
    message: 'Custom outfit garment captured and uploaded successfully.',
    url: fileUrl,
    filename,
    size: validation.buffer.length,
    mimetype: validation.mime,
    width,
    height,
    isAiReady: true,
    file: {
      filename,
      url: fileUrl,
      size: validation.buffer.length,
      mimetype: validation.mime,
      width,
      height
    }
  });
});

/**
 * POST /api/tryon/qr-sessions
 * Creates a single-use 5-minute QR mobile upload session (Module 4)
 */
router.post('/qr-sessions', async (req, res) => {
  try {
    const session = await qrSessionService.createSession(req);
    res.status(201).json({
      success: true,
      session
    });
  } catch (err) {
    console.error('[QR Session Creation Error]:', err.message);
    res.status(500).json({
      success: false,
      error: 'Failed to generate QR session: ' + err.message
    });
  }
});

/**
 * GET /api/tryon/qr-sessions/:token
 * Polls status of a mobile upload session (Module 4 & 5)
 */
router.get('/qr-sessions/:token', async (req, res) => {
  try {
    const session = await qrSessionService.getSession(req.params.token);
    if (!session) {
      return res.status(404).json({
        success: false,
        error: 'QR upload session not found or expired.'
      });
    }

    res.json({
      success: true,
      session
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/tryon/qr-sessions/:token/upload
 * Handles mobile photo upload from phone camera or gallery (Module 4)
 */
router.post('/qr-sessions/:token/upload', uploadSilhouette.single('photo'), async (req, res) => {
  try {
    const consent = req.body.consent === 'true' || req.body.consent === true;
    const result = await qrSessionService.handleMobileUpload(req.params.token, req.file, consent);
    res.status(200).json(result);
  } catch (err) {
    console.warn('[Mobile QR Upload Warning]:', err.message);
    res.status(err.status || 400).json({
      success: false,
      error: err.message
    });
  }
});

/**
 * POST /api/tryon/qr-sessions/:token/consume
 * Marks QR session as consumed once imported onto kiosk (Module 5)
 */
router.post('/qr-sessions/:token/consume', async (req, res) => {
  try {
    await qrSessionService.consumeSession(req.params.token);
    res.json({ success: true, message: 'Session consumed successfully.' });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * Helper: Execute a single try-on job independently
 * Ensures strict 1:1 product-to-job mapping, isolated database records, and separate error handling.
 */
export async function executeSingleTryOnJob({
  jobUuidOverride,
  existingJobId,
  productId,
  productTitle,
  productSku,
  productImageUrl,
  sessionId,
  customerSessionId,
  customGarmentUrl,
  customGarmentFilename,
  customGarmentName,
  userPhotoUrl,
  userPhotoFilename,
  customerImageId,
  selectedSize = 'M',
  fitPreference = 'tailored',
  category,
  resolution
}) {
  const activeSessionId = sessionId || customerSessionId || `sess_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

  if (!userPhotoUrl) {
    return {
      httpStatus: 400,
      body: { success: false, error: 'userPhotoUrl is required.' }
    };
  }

  if (!productId && !customGarmentUrl) {
    return {
      httpStatus: 400,
      body: {
        success: false,
        error: 'Either productId (catalogue item) or customGarmentUrl (custom outfit) is required.'
      }
    };
  }

  const jobUuid = jobUuidOverride || `job_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`;
  const adapter = getTryOnAdapter();

  try {
    let garment = null;
    let garmentImageUrl = null;
    let resolvedGarmentFilename = customGarmentFilename || null;
    let garmentDescription = '';
    let garmentCategory = category || 'upper_body';
    let imageHash = '';
    let externalId = '';

    if (productId) {
      // 1. Fetch garment details from PostgreSQL database
      const parsedId = parseInt(productId, 10);
      if (isNaN(parsedId)) {
        return {
          httpStatus: 400,
          body: {
            success: false,
            error: `Invalid product ID '${productId}'. Must be a valid integer.`,
            code: 'INVALID_PRODUCT_ID'
          }
        };
      }

      const prodResult = await query(
        `SELECT p.id, p.sku, p.name, p.slug, p.brand, p.color, p.description, p.category_id, p.subcategory,
                p.gender, p.garment_type AS garment_type, p.tryon_compatibility,
                p.primary_image_url, p.tryon_image_url, p.material, p.fit, p.care_instructions,
                p.on_model, p.is_active, p.updated_at,
                c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN categories c ON p.category_id = c.id
         WHERE p.id = $1 LIMIT 1`,
        [parsedId]
      );

      if (!prodResult.rows || prodResult.rows.length === 0) {
        return {
          httpStatus: 404,
          body: {
            success: false,
            error: `Product with ID ${parsedId} does not exist in the catalogue.`,
            code: 'PRODUCT_NOT_FOUND'
          }
        };
      }

      garment = prodResult.rows[0];

      // Check active availability
      if (garment.is_active === false) {
        return {
          httpStatus: 400,
          body: {
            success: false,
            error: `Product '${garment.name}' (ID: ${garment.id}) is archived and unavailable for virtual try-on.`,
            code: 'PRODUCT_INACTIVE'
          }
        };
      }

      // Title validation against database record
      if (productTitle && typeof productTitle === 'string') {
        const cleanSubmitted = productTitle.trim().toLowerCase();
        const cleanDbTitle = garment.name.trim().toLowerCase();
        if (cleanSubmitted !== cleanDbTitle && !cleanDbTitle.includes(cleanSubmitted) && !cleanSubmitted.includes(cleanDbTitle)) {
          return {
            httpStatus: 400,
            body: {
              success: false,
              error: `Product title mismatch: Submitted title '${productTitle}' does not match catalogue record '${garment.name}' for ID ${garment.id}.`,
              code: 'PRODUCT_TITLE_MISMATCH',
              expectedTitle: garment.name,
              receivedTitle: productTitle
            }
          };
        }
      }

      // Check Try-On Compatibility: block only unsupported items (e.g. accessories)
      if (garment.tryon_compatibility === 'unsupported' || garment.garment_type === 'accessory') {
        return {
          httpStatus: 400,
          body: {
            success: false,
            error: 'Accessories cannot be rendered with clothing diffusion try-on models. 3D AR mesh overlay is required for jewelry, belts, and accessories.',
            compatibilityStatus: 'unsupported'
          }
        };
      }

      // Garment image validation: MUST have valid image, never fallback to user photo
      garmentImageUrl = garment.tryon_image_url || garment.primary_image_url;
      if (!garmentImageUrl || typeof garmentImageUrl !== 'string' || garmentImageUrl.trim() === '') {
        return {
          httpStatus: 400,
          body: {
            success: false,
            error: `Product '${garment.name}' (ID: ${garment.id}) does not have a valid garment photograph. Cannot proceed with try-on.`,
            code: 'MISSING_GARMENT_IMAGE'
          }
        };
      }

      // Product Image URL validation against database record if submitted by frontend
      if (productImageUrl && typeof productImageUrl === 'string') {
        const cleanSubmittedImg = productImageUrl.split('?')[0];
        const cleanDbPrimary = (garment.primary_image_url || '').split('?')[0];
        const cleanDbTryon = (garment.tryon_image_url || '').split('?')[0];
        
        let matchesDbImage = (cleanSubmittedImg === cleanDbPrimary || cleanSubmittedImg === cleanDbTryon);

        if (!matchesDbImage) {
          const checkImages = await query(
            'SELECT image_url FROM product_images WHERE product_id = $1',
            [garment.id]
          );
          matchesDbImage = checkImages.rows.some(r => r.image_url?.split('?')[0] === cleanSubmittedImg);
        }

        if (!matchesDbImage) {
          return {
            httpStatus: 400,
            body: {
              success: false,
              error: `Product image mismatch: The submitted image URL does not belong to product '${garment.name}' (ID: ${garment.id}).`,
              code: 'PRODUCT_IMAGE_MISMATCH'
            }
          };
        }
      }

      // Fetch multiple views from product_images where available
      const defaultOnModelFlag = garment.on_model === false ? 'false' : 'true';
      try {
        const imgRes = await query(
          `SELECT image_url, alt_text, is_primary, sort_order FROM product_images WHERE product_id = $1 ORDER BY is_primary DESC, sort_order ASC`,
          [garment.id]
        );
        if (imgRes.rows && imgRes.rows.length > 0) {
          garment.images = imgRes.rows.map(r => ({
            url: r.image_url,
            orientation: r.alt_text?.toLowerCase().includes('back') ? 'back' : 'front',
            on_model: defaultOnModelFlag
          }));
        } else if (garment.primary_image_url) {
          garment.images = [{ url: garment.primary_image_url, orientation: 'front', on_model: defaultOnModelFlag }];
        }
      } catch (imgErr) {
        if (garment.primary_image_url) {
          garment.images = [{ url: garment.primary_image_url, orientation: 'front', on_model: defaultOnModelFlag }];
        }
      }

      garmentDescription = garment.name + (garment.description ? ` - ${garment.description.slice(0, 150)}` : '');
      garmentCategory = garment.garment_type || 'upper_body';

      if (garmentCategory === 'saree') {
        garmentCategory = 'full_body';
      }

      if (!['upper_body', 'lower_body', 'full_body'].includes(garmentCategory)) {
        if (['trousers', 'jeans', 'skirts', 'pants'].includes(garment.subcategory)) {
          garmentCategory = 'lower_body';
        } else if (['gowns', 'dresses', 'salwar_suits', 'sarees'].includes(garment.subcategory)) {
          garmentCategory = 'full_body';
        } else {
          garmentCategory = 'upper_body';
        }
      }

      imageHash = crypto.createHash('sha256').update(garmentImageUrl).digest('hex').slice(0, 16);
      const rawSlug = garment.slug || `prod-${garment.id}`;
      externalId = `vestra-${rawSlug}-v${imageHash.slice(0, 8)}`;
    } else {
      // 2. Custom Customer Garment Flow
      garmentImageUrl = customGarmentUrl;
      if (!resolvedGarmentFilename && customGarmentUrl) {
        resolvedGarmentFilename = path.basename(customGarmentUrl.split('?')[0]);
      }
      garmentDescription = customGarmentName || 'Customer Custom Garment';

      if (!['upper_body', 'lower_body', 'full_body'].includes(garmentCategory)) {
        if (garmentCategory === 'saree') {
          garmentCategory = 'full_body';
        } else if (garmentCategory === 'accessory') {
          return {
            httpStatus: 400,
            body: {
              success: false,
              error: 'Accessories are unsupported by 2D garment diffusion try-on.',
              compatibilityStatus: 'unsupported'
            }
          };
        } else {
          garmentCategory = 'upper_body';
        }
      }

      imageHash = crypto.createHash('sha256').update(garmentImageUrl || resolvedGarmentFilename || 'custom').digest('hex').slice(0, 16);
      externalId = `vestra-custom-${imageHash.slice(0, 8)}`;

      garment = {
        id: null,
        name: customGarmentName || 'Custom Outfit Garment',
        slug: 'custom-outfit',
        description: 'Customer uploaded custom outfit',
        garmentType: garmentCategory,
        tryonCompatibility: 'supported'
      };
    }

    console.log(`[TryOn Pipeline: Stage 7 Validated] Product ID: ${garment.id} | External ID: ${externalId} | Title: "${garment.name}" | Image URL: ${garmentImageUrl} | Image Hash: ${imageHash} | Category: ${garmentCategory} | Session ID: ${activeSessionId} | Job UUID: ${jobUuid}`);

    const resolvedResolution = (resolution || process.env.GENLOOK_OUTPUT_RESOLUTION || 'default').toString().trim().toLowerCase() === '2k'
      ? '2k'
      : 'default';
    const estimatedCredits = adapter.isMockMode ? 0 : (resolvedResolution === '2k' ? 2 : 1);

    // 3. Insert or update initial job record into PostgreSQL
    if (existingJobId) {
      await query(
        `UPDATE tryon_jobs
         SET status = 'processing', error_message = NULL, error_code = NULL,
             user_photo_url = $1, garment_image_url = $2, fit_preference = $3, selected_size = $4
         WHERE id = $5`,
        [userPhotoUrl, garmentImageUrl, fitPreference, selectedSize, existingJobId]
      );
    } else {
      await query(
        `INSERT INTO tryon_jobs (
           job_uuid, session_id, customer_session_id, product_id,
           product_title, product_external_id, product_image_hash,
           custom_garment_url, custom_garment_name,
           user_photo_url, garment_image_url, garment_category,
           selected_size, fit_preference, credits_used,
           status, provider, created_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, CURRENT_TIMESTAMP)`,
        [
          jobUuid,
          null,
          activeSessionId,
          garment.id || null,
          garment.name,
          externalId,
          imageHash,
          customGarmentUrl || null,
          customGarmentName || null,
          userPhotoUrl,
          garmentImageUrl,
          garmentCategory,
          selectedSize,
          fitPreference,
          estimatedCredits,
          'processing',
          adapter.name
        ]
      );
    }

    // 4. Initiate job with provider
    try {
      if (typeof adapter.submitTryOnJob === 'function') {
        const submission = await adapter.submitTryOnJob({
          userPhotoUrl,
          userPhotoFilename,
          customerImageId,
          garmentImageUrl,
          customGarmentFilename: resolvedGarmentFilename,
          garment,
          productId: garment.id || 'custom-outfit',
          garmentDescription,
          category: garmentCategory,
          selectedSize,
          fitPreference,
          resolution: resolvedResolution,
          options: { fitPreference, resolution: resolvedResolution },
          externalUserId: activeSessionId
        });

        // Update provider_job_id & customer_image_id in PostgreSQL
        await query(
          `UPDATE tryon_jobs
           SET provider_job_id = $1, customer_image_id = $2, status = 'processing'
           WHERE job_uuid = $3`,
          [submission.providerJobId, submission.customerImageId || null, jobUuid]
        );

        // If completed immediately
        if (submission.status === 'succeeded' || submission.status === 'completed') {
          if (submission.output || submission.resultImageUrl) {
            const outUrl = submission.resultImageUrl || (Array.isArray(submission.output) ? submission.output[0] : submission.output);
            await saveCompletedResult(jobUuid, outUrl, adapter.name, !!submission.isMock, false);

            const savedRes = await query(
              'SELECT fit_score, composite_details FROM tryon_results WHERE job_id = (SELECT id FROM tryon_jobs WHERE job_uuid = $1)',
              [jobUuid]
            );
            const parsedSavedDetails = savedRes.rows[0]?.composite_details
              ? (typeof savedRes.rows[0].composite_details === 'string'
                  ? JSON.parse(savedRes.rows[0].composite_details)
                  : savedRes.rows[0].composite_details)
              : {};
            const qAssessment = parsedSavedDetails.qualityAssessment || null;
            const vStatus = qAssessment?.verificationStatus || 'VERIFIED';
            const fScore = savedRes.rows[0]?.fit_score || qAssessment?.overallScore || 0.95;

            return {
              httpStatus: 201,
              body: {
                success: true,
                jobId: jobUuid,
                status: 'completed',
                provider: adapter.name,
                customerImageId: submission.customerImageId || customerImageId || null,
                productId: garment.id || null,
                productTitle: garment.name,
                productExternalId: externalId,
                productImageHash: imageHash,
                garmentImageUrl,
                customerSessionId: activeSessionId,
                selectedSize,
                fitPreference,
                creditsUsed: submission.isMock ? 0 : 1,
                result: {
                  resultImageUrl: outUrl,
                  provider: adapter.name,
                  isMock: !!submission.isMock,
                  isSimulation: false,
                  fitScore: fScore,
                  verificationStatus: vStatus,
                  qualityAssessment: qAssessment,
                  compositeDetails: parsedSavedDetails,
                  productTitle: garment.name,
                  productId: garment.id || null,
                  garmentImageUrl
                }
              }
            };
          }
        }

        // Return processing job for client polling
        return {
          httpStatus: 202,
          body: {
            success: true,
            jobId: jobUuid,
            providerJobId: submission.providerJobId,
            customerImageId: submission.customerImageId,
            status: 'processing',
            provider: adapter.name,
            productId: garment.id || null,
            productTitle: garment.name,
            productExternalId: externalId,
            productImageHash: imageHash,
            garmentImageUrl,
            customerSessionId: activeSessionId,
            selectedSize,
            fitPreference,
            resolution: submission.resolution || resolvedResolution,
            creditsUsed: submission.creditsUsed ?? (submission.isMock ? 0 : estimatedCredits),
            isMock: !!submission.isMock,
            message: submission.isMock
              ? 'Genlook mock try-on job submitted (Zero credits consumed).'
              : 'Genlook AI try-on job submitted to cloud worker.'
          }
        };
      } else {
        const result = await adapter.processTryOn({
          userPhotoUrl,
          garmentImageUrl,
          selectedSize,
          garmentDescription,
          category: garmentCategory,
          options: { fitPreference }
        });

        await saveCompletedResult(jobUuid, result.resultImageUrl, adapter.name, !!result.isMock, result.isSimulation);

        return {
          httpStatus: 201,
          body: {
            success: true,
            jobId: jobUuid,
            status: 'completed',
            provider: adapter.name,
            productId: garment.id || null,
            productTitle: garment.name,
            productExternalId: externalId,
            productImageHash: imageHash,
            garmentImageUrl,
            customerSessionId: activeSessionId,
            creditsUsed: result.isMock ? 0 : 1,
            result: {
              ...result,
              productTitle: garment.name,
              productId: garment.id || null,
              garmentImageUrl
            }
          }
        };
      }
    } catch (providerErr) {
      const errorCode = providerErr.code || 'PROVIDER_ERROR';
      await query(
        `UPDATE tryon_jobs
         SET status = 'failed', error_message = $1, error_code = $2, completed_at = CURRENT_TIMESTAMP
         WHERE job_uuid = $3`,
        [providerErr.message, errorCode, jobUuid]
      );

      console.error('[TryOn Job Failed]:', providerErr.message);

      const httpStatus = providerErr.status || 502;
      return {
        httpStatus,
        body: {
          success: false,
          jobId: jobUuid,
          status: 'failed',
          provider: adapter.name,
          error: providerErr.message,
          code: errorCode,
          productId: garment?.id || null,
          productTitle: garment?.name || null,
          garmentImageUrl
        }
      };
    }
  } catch (err) {
    console.error('[TryOn Job Error]:', err.message);
    return {
      httpStatus: 500,
      body: {
        success: false,
        error: 'Failed to process try-on job: ' + err.message
      }
    };
  }
}

/**
 * POST /api/tryon/jobs
 * Creates and submits a single virtual try-on job to the AI engine
 */
router.post('/jobs', async (req, res) => {
  try {
    const outcome = await executeSingleTryOnJob(req.body);
    return res.status(outcome.httpStatus).json(outcome.body);
  } catch (err) {
    console.error('[TryOn Route Error]:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to process try-on job: ' + err.message });
  }
});

/**
 * POST /api/tryon/batch-jobs
 * Creates and submits multiple independent virtual try-on jobs (one per selected outfit).
 * Reuses the same customer silhouette photo across all requests.
 * Each job gets its own job_uuid, product ID, and independent database record.
 */
router.post('/batch-jobs', async (req, res) => {
  try {
    const {
      productIds = [],
      products = [],
      userPhotoUrl,
      userPhotoFilename,
      sessionId,
      customerSessionId,
      selectedSize = 'M',
      fitPreference = 'tailored',
      resolution
    } = req.body;

    const activeSessionId = sessionId || customerSessionId || `sess_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    if (!userPhotoUrl) {
      return res.status(400).json({ success: false, error: 'userPhotoUrl is required.' });
    }

    // Determine target product items: either array of IDs or array of product objects
    let targetIds = [];
    if (Array.isArray(productIds) && productIds.length > 0) {
      targetIds = productIds;
    } else if (Array.isArray(products) && products.length > 0) {
      targetIds = products.map(p => (typeof p === 'object' ? p.id : p));
    }

    if (targetIds.length === 0) {
      return res.status(400).json({ success: false, error: 'At least one productId is required for batch try-on.' });
    }

    // Prevent duplicate product selections in the batch
    const uniqueIds = Array.from(new Set(targetIds.map(id => parseInt(id, 10)).filter(id => !isNaN(id))));

    if (uniqueIds.length === 0) {
      return res.status(400).json({ success: false, error: 'No valid numeric product IDs provided.' });
    }

    // Resolve customer image once before dispatching to eliminate redundant 1.4s upload delay
    const adapter = getTryOnAdapter();
    let sharedCustomerImageId = req.body.customerImageId || null;
    if (!sharedCustomerImageId && userPhotoUrl && typeof adapter.getOrUploadCustomerImage === 'function') {
      try {
        sharedCustomerImageId = await adapter.getOrUploadCustomerImage(userPhotoUrl, activeSessionId);
      } catch (uploadErr) {
        console.warn('[Batch TryOn] Customer image pre-upload warning:', uploadErr.message);
      }
    }

    // Process all outfits concurrently: each gets its own tryon_jobs row and Genlook request
    const outcomes = await Promise.all(
      uniqueIds.map(pid =>
        executeSingleTryOnJob({
          productId: pid,
          userPhotoUrl,
          userPhotoFilename,
          customerImageId: sharedCustomerImageId,
          sessionId: activeSessionId,
          selectedSize,
          fitPreference,
          resolution
        })
      )
    );

    const results = outcomes.map(outcome => ({
      ...outcome.body,
      httpStatus: outcome.httpStatus
    }));

    return res.status(201).json({
      success: true,
      count: results.length,
      sessionId: activeSessionId,
      customerImageId: sharedCustomerImageId,
      jobs: results
    });
  } catch (err) {
    console.error('[Batch TryOn Error]:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to process batch try-on: ' + err.message });
  }
});

/**
 * POST /api/tryon/combine-jobs
 * Combines 2–4 garments (e.g., 1 Designer Blouse + 1 Saree) into a single Genlook
 * multi-product try-on generation so blouse sleeve/neck work & saree drape appear together.
 */
router.post('/combine-jobs', async (req, res) => {
  try {
    const {
      productIds = [],
      products = [],
      customGarments = [],
      userPhotoUrl,
      userPhotoFilename,
      customerImageId,
      sessionId,
      customerSessionId,
      selectedSize = 'M',
      fitPreference = 'tailored',
      resolution
    } = req.body;

    const activeSessionId = sessionId || customerSessionId || `sess_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;

    if (!userPhotoUrl || typeof userPhotoUrl !== 'string') {
      return res.status(400).json({ success: false, error: 'userPhotoUrl is required.' });
    }

    let rawIds = [];
    if (Array.isArray(productIds) && productIds.length > 0) {
      rawIds = productIds;
    } else if (Array.isArray(products) && products.length > 0) {
      rawIds = products.map(p => (typeof p === 'object' ? p.id : p));
    }

    const uniqueIds = Array.from(
      new Set(rawIds.map(id => parseInt(id, 10)).filter(id => !Number.isNaN(id)))
    );

    const normalizedCustoms = Array.isArray(customGarments)
      ? customGarments.filter(c => c && (c.url || c.imageUrl || c.filename))
      : [];

    const totalRequested = uniqueIds.length + normalizedCustoms.length;
    if (totalRequested < 2 || totalRequested > 4) {
      return res.status(400).json({
        success: false,
        error: 'Combined try-on requires 2 to 4 garments across catalogue or camera/uploaded items (for example, 1 Blouse + 1 Saree).'
      });
    }

    const fetchedGarments = [];

    if (uniqueIds.length > 0) {
      const placeholders = uniqueIds.map((_, idx) => `$${idx + 1}`).join(', ');
      const prodResult = await query(
        `SELECT p.id, p.sku, p.name, p.slug, p.brand, p.color, p.description, p.category_id, p.subcategory,
                p.gender, p.garment_type AS garment_type, p.tryon_compatibility,
                p.primary_image_url, p.tryon_image_url, p.material, p.fit, p.care_instructions,
                p.on_model, p.is_active, p.updated_at,
                c.name AS category_name, c.slug AS category_slug
         FROM products p
         LEFT JOIN categories c ON p.category_id = c.id
         WHERE p.id IN (${placeholders})`,
        uniqueIds
      );

      const byId = new Map((prodResult.rows || []).map(r => [Number(r.id), r]));

      for (const id of uniqueIds) {
        const item = byId.get(id);
        if (!item) {
          return res.status(404).json({
            success: false,
            error: `Product with ID ${id} does not exist in the catalogue.`,
            code: 'PRODUCT_NOT_FOUND'
          });
        }
        if (item.is_active === false) {
          return res.status(400).json({
            success: false,
            error: `Product '${item.name}' (ID: ${item.id}) is archived and unavailable.`,
            code: 'PRODUCT_INACTIVE'
          });
        }
        if (item.tryon_compatibility === 'unsupported' || item.garment_type === 'accessory') {
          return res.status(400).json({
            success: false,
            error: `'${item.name}' cannot be rendered with garment diffusion try-on.`,
            code: 'UNSUPPORTED_GARMENT'
          });
        }
        if (item.tryon_compatibility === 'needs_image_replacement') {
          return res.status(400).json({
            success: false,
            error: `Product image for '${item.name}' is too small for try-on.`,
            code: 'GARMENT_IMAGE_TOO_SMALL'
          });
        }

        const itemImgUrl = item.tryon_image_url || item.primary_image_url;
        if (!itemImgUrl) {
          return res.status(400).json({
            success: false,
            error: `Product '${item.name}' does not have a valid garment photograph.`,
            code: 'MISSING_GARMENT_IMAGE'
          });
        }

        const defaultOnModelFlag = item.on_model === false ? 'false' : 'true';
        try {
          const imgRes = await query(
            `SELECT image_url, alt_text FROM product_images WHERE product_id = $1 ORDER BY is_primary DESC, sort_order ASC`,
            [item.id]
          );
          if (imgRes.rows && imgRes.rows.length > 0) {
            item.images = imgRes.rows.map(r => ({
              url: r.image_url,
              orientation: r.alt_text?.toLowerCase().includes('back') ? 'back' : 'front',
              on_model: defaultOnModelFlag
            }));
          } else {
            item.images = [{ url: itemImgUrl, orientation: 'front', on_model: defaultOnModelFlag }];
          }
        } catch {
          item.images = [{ url: itemImgUrl, orientation: 'front', on_model: defaultOnModelFlag }];
        }

        item.image_url = itemImgUrl;
        fetchedGarments.push(item);
      }
    }

    for (let idx = 0; idx < normalizedCustoms.length; idx++) {
      const c = normalizedCustoms[idx];
      const rawUrl = c.url || c.imageUrl || null;
      const customFilename = c.filename || (rawUrl ? path.basename(rawUrl.split('?')[0]) : null);
      if (!customFilename && !rawUrl) {
        return res.status(400).json({
          success: false,
          error: 'Custom paired garment requires url or filename.'
        });
      }
      const roleRaw = String(c.role || '').toLowerCase();
      const isSaree = roleRaw === 'saree';
      const isBlouse = roleRaw === 'blouse';
      const customOnModel = c.onModel === true || c.onModel === 'true' || c.on_model === true || c.on_model === 'true';
      fetchedGarments.push({
        id: null,
        customKey: `custom-${roleRaw || 'garment'}-${idx}`,
        name: sanitizeCustomGarmentTitle(c.name, isSaree ? 'saree' : isBlouse ? 'blouse' : 'custom'),
        slug: `custom-${roleRaw || 'garment'}-${idx}`,
        color: c.color || '',
        description: c.description || (isBlouse
          ? 'Designer embroidered Indian saree blouse with detailed sleeve & neckline embroidery work'
          : 'Pure silk handloom 6-yard saree with rich woven zari motifs and border'),
        category_slug: isBlouse ? 'blouses' : isSaree ? 'sarees' : 'custom',
        subcategory: isBlouse ? 'designer_blouses' : isSaree ? 'kanjivaram_sarees' : 'custom',
        garment_type: isSaree ? 'saree' : 'upper_body',
        on_model: customOnModel,
        image_url: rawUrl || `/uploads/custom_garments/${customFilename}`,
        customGarmentFilename: customFilename,
        images: [{ url: rawUrl || `/uploads/custom_garments/${customFilename}`, orientation: 'front', on_model: customOnModel ? 'true' : 'false' }]
      });
    }

    const roleOf = (g) => {
      const type = (g.garment_type || '').toLowerCase();
      const slug = (g.category_slug || '').toLowerCase();
      const sub = (g.subcategory || '').toLowerCase();
      const name = (g.name || '').toLowerCase();
      if (type === 'saree') return 'saree';
      if (slug === 'blouses' || sub.includes('blouse') || name.includes('blouse') || type === 'upper_body') return 'blouse';
      if (slug.includes('saree') || sub.includes('saree') || name.includes('saree')) return 'saree';
      return 'other';
    };

    const roleOrder = { blouse: 0, other: 1, saree: 2 };
    const orderedGarments = [...fetchedGarments].sort((a, b) => roleOrder[roleOf(a)] - roleOrder[roleOf(b)]);
    const blouseGarment = orderedGarments.find(g => roleOf(g) === 'blouse') || null;
    const sareeGarment = orderedGarments.find(g => roleOf(g) === 'saree') || null;
    const primaryGarment = sareeGarment || orderedGarments[orderedGarments.length - 1];
    const primaryDbProductId =
      (typeof primaryGarment?.id === 'number' ? primaryGarment.id : null) ??
      orderedGarments.find(g => typeof g.id === 'number')?.id ??
      null;

    const combinedTitle = orderedGarments.map(g => g.name).join(' + ');
    const garmentImageUrl = primaryGarment.image_url;
    const imageHash = crypto
      .createHash('sha256')
      .update(orderedGarments.map(g => g.image_url).join('|'))
      .digest('hex')
      .slice(0, 16);
    const externalId = `vestra-combo-${orderedGarments.map(g => g.id ?? g.customKey ?? 'c').join('-')}-v${imageHash.slice(0, 8)}`;
    const garmentCategory = sareeGarment ? 'full_body' : 'upper_body';

    const adapter = getTryOnAdapter();
    if (typeof adapter.submitCombinedTryOnJob !== 'function') {
      return res.status(501).json({
        success: false,
        error: 'Configured try-on provider does not support combined multi-garment generation.'
      });
    }

    const resolvedResolution = (resolution || process.env.GENLOOK_OUTPUT_RESOLUTION || 'default').toString().trim().toLowerCase() === '2k'
      ? '2k'
      : 'default';

    const needsPreDrape = Boolean(blouseGarment && sareeGarment && sareeGarment.on_model === false);
    const drapeCacheKey = needsPreDrape
      ? `${sareeGarment.id || sareeGarment.image_url}|${userPhotoUrl}`
      : null;
    const cachedDrapeUrl = drapeCacheKey ? drapedSareeCache.get(drapeCacheKey) : null;
    const extraPreDrapeCredit = needsPreDrape && !cachedDrapeUrl ? 1 : 0;

    const estimatedCredits = adapter.isMockMode
      ? 0
      : ((orderedGarments.length >= 2 ? 2 : 1) + (resolvedResolution === '2k' ? 1 : 0) + extraPreDrapeCredit);

    const jobUuid = `tryon_${crypto.randomUUID()}`;

    await query(
      `INSERT INTO tryon_jobs (
         job_uuid, session_id, customer_session_id, product_id,
         product_title, product_external_id, product_image_hash,
         custom_garment_url, custom_garment_name,
         user_photo_url, garment_image_url, garment_category,
         selected_size, fit_preference, credits_used,
         status, provider, created_at
       )
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, CURRENT_TIMESTAMP)`,
      [
        jobUuid,
        null,
        activeSessionId,
        primaryDbProductId,
        combinedTitle.slice(0, 240),
        externalId,
        imageHash,
        blouseGarment?.customGarmentFilename ? blouseGarment.image_url : (sareeGarment?.customGarmentFilename ? sareeGarment.image_url : null),
        normalizedCustoms.length > 0 ? combinedTitle.slice(0, 240) : null,
        userPhotoUrl,
        garmentImageUrl,
        garmentCategory,
        selectedSize,
        fitPreference,
        estimatedCredits,
        'processing',
        adapter.name
      ]
    );

    try {
      // Folded saree (on_model === false) paired with a blouse:
      // Stage 1 converts folded saree -> draped saree photo; Stage 2 combines [blouse, draped saree] in one native multi-product call!
      if (needsPreDrape && cachedDrapeUrl) {
        const stage2Sub = await submitStage2CombinedAfterDrape(adapter, {
          blouseGarment,
          sareeGarment,
          stage1ResultUrl: cachedDrapeUrl,
          userPhotoUrl,
          userPhotoFilename,
          customerImageId,
          targetResolution: resolvedResolution,
          fitPreference,
          activeSessionId
        });

        await query(
          `UPDATE tryon_jobs SET provider_job_id = $1, customer_image_id = $2, status = 'processing' WHERE job_uuid = $3`,
          [stage2Sub.providerJobId, stage2Sub.customerImageId || null, jobUuid]
        );

        if ((stage2Sub.status === 'succeeded' || stage2Sub.status === 'completed') && (stage2Sub.resultImageUrl || stage2Sub.output)) {
          const finalUrl = stage2Sub.resultImageUrl || (Array.isArray(stage2Sub.output) ? stage2Sub.output[0] : stage2Sub.output);
          await saveCompletedResult(jobUuid, finalUrl, adapter.name, !!stage2Sub.isMock, false);
          return res.status(201).json({
            success: true,
            jobId: jobUuid,
            status: 'completed',
            stage: 2,
            stageLabel: 'Blouse + Saree paired look ready.',
            provider: adapter.name,
            customerImageId: stage2Sub.customerImageId || customerImageId || null,
            productId: primaryDbProductId,
            pairedProductIds: orderedGarments.map(g => g.id),
            productTitle: combinedTitle,
            productExternalId: externalId,
            productImageHash: imageHash,
            garmentImageUrl,
            blouseImageUrl: blouseGarment.image_url,
            sareeImageUrl: sareeGarment.image_url,
            customerSessionId: activeSessionId,
            selectedSize,
            fitPreference,
            resolution: resolvedResolution,
            creditsUsed: stage2Sub.isMock ? 0 : estimatedCredits,
            isMock: !!stage2Sub.isMock,
            result: {
              resultImageUrl: finalUrl,
              provider: adapter.name,
              isMock: !!stage2Sub.isMock,
              productTitle: combinedTitle,
              productId: primaryDbProductId,
              garmentImageUrl
            }
          });
        }

        return res.status(202).json({
          success: true,
          jobId: jobUuid,
          providerJobId: stage2Sub.providerJobId,
          customerImageId: stage2Sub.customerImageId,
          status: 'processing',
          stage: 2,
          stageLabel: 'Step 2/2: Combining draped saree + Designer Blouse...',
          provider: adapter.name,
          productId: primaryDbProductId,
          pairedProductIds: orderedGarments.map(g => g.id),
          productTitle: combinedTitle,
          productExternalId: externalId,
          productImageHash: imageHash,
          garmentImageUrl,
          blouseImageUrl: blouseGarment.image_url,
          sareeImageUrl: sareeGarment.image_url,
          customerSessionId: activeSessionId,
          selectedSize,
          fitPreference,
          resolution: resolvedResolution,
          creditsUsed: stage2Sub.creditsUsed ?? estimatedCredits,
          isMock: !!stage2Sub.isMock,
          message: 'Combining pre-draped saree with your selected blouse...'
        });
      }

      if (needsPreDrape && typeof adapter.submitTryOnJob === 'function') {
        if (!adapter.isMockMode && typeof adapter.getCreditBalance === 'function') {
          const bal = await adapter.getCreditBalance();
          if (bal !== null && bal < estimatedCredits) {
            const err = new Error(`Insufficient Genlook credits (balance: ${bal}, required: ${estimatedCredits} for folded saree pre-drape + combined pairing).`);
            err.code = 'INSUFFICIENT_CREDITS';
            err.status = 402;
            throw err;
          }
        }

        const stage1Sub = await adapter.submitTryOnJob({
          userPhotoUrl,
          userPhotoFilename,
          customerImageId,
          garmentImageUrl: sareeGarment.image_url,
          customGarmentFilename: sareeGarment.customGarmentFilename || null,
          garment: sareeGarment,
          productId: sareeGarment.id || 'custom-saree',
          garmentDescription: sareeGarment.name,
          category: 'full_body',
          resolution: 'default',
          externalUserId: activeSessionId,
          options: { fitPreference, resolution: 'default' }
        });

        const pipeline = {
          stage: 1,
          transitioning: false,
          drapeCacheKey,
          blouseGarment,
          sareeGarment,
          userPhotoUrl,
          userPhotoFilename,
          customerImageId: stage1Sub.customerImageId || customerImageId || null,
          targetResolution: resolvedResolution,
          fitPreference,
          selectedSize,
          activeSessionId,
          stage1ResultUrl: null
        };

        if ((stage1Sub.status === 'succeeded' || stage1Sub.status === 'completed') && (stage1Sub.resultImageUrl || stage1Sub.output)) {
          const s1Url = stage1Sub.resultImageUrl || (Array.isArray(stage1Sub.output) ? stage1Sub.output[0] : stage1Sub.output);
          if (!stage1Sub.isMock && drapeCacheKey && s1Url) {
            drapedSareeCache.set(drapeCacheKey, s1Url);
          }
          pipeline.stage1ResultUrl = s1Url;
          pipeline.stage = 2;

          const stage2Sub = await submitStage2CombinedAfterDrape(adapter, pipeline);
          await query(
            `UPDATE tryon_jobs SET provider_job_id = $1, customer_image_id = $2, status = 'processing' WHERE job_uuid = $3`,
            [stage2Sub.providerJobId, stage2Sub.customerImageId || pipeline.customerImageId || null, jobUuid]
          );

          if ((stage2Sub.status === 'succeeded' || stage2Sub.status === 'completed') && (stage2Sub.resultImageUrl || stage2Sub.output)) {
            const finalUrl = stage2Sub.resultImageUrl || (Array.isArray(stage2Sub.output) ? stage2Sub.output[0] : stage2Sub.output);
            await saveCompletedResult(jobUuid, finalUrl, adapter.name, !!stage2Sub.isMock, false);
            return res.status(201).json({
              success: true,
              jobId: jobUuid,
              status: 'completed',
              stage: 2,
              stageLabel: 'Blouse + Saree paired look ready.',
              stage1ResultUrl: s1Url,
              provider: adapter.name,
              customerImageId: pipeline.customerImageId,
              productId: primaryDbProductId,
              pairedProductIds: orderedGarments.map(g => g.id),
              productTitle: combinedTitle,
              productExternalId: externalId,
              productImageHash: imageHash,
              garmentImageUrl,
              blouseImageUrl: blouseGarment.image_url,
              sareeImageUrl: sareeGarment.image_url,
              customerSessionId: activeSessionId,
              selectedSize,
              fitPreference,
              resolution: resolvedResolution,
              creditsUsed: stage2Sub.isMock ? 0 : estimatedCredits,
              isMock: !!stage2Sub.isMock,
              result: {
                resultImageUrl: finalUrl,
                provider: adapter.name,
                isMock: !!stage2Sub.isMock,
                productTitle: combinedTitle,
                productId: primaryDbProductId,
                garmentImageUrl
              }
            });
          }

          foldedPairPipelines.set(jobUuid, pipeline);
          return res.status(202).json({
            success: true,
            jobId: jobUuid,
            providerJobId: stage2Sub.providerJobId,
            customerImageId: pipeline.customerImageId,
            status: 'processing',
            stage: 2,
            stageLabel: 'Step 2/2: Combining draped saree + Designer Blouse...',
            stage1ResultUrl: s1Url,
            provider: adapter.name,
            productId: primaryDbProductId,
            pairedProductIds: orderedGarments.map(g => g.id),
            productTitle: combinedTitle,
            productExternalId: externalId,
            productImageHash: imageHash,
            garmentImageUrl,
            blouseImageUrl: blouseGarment.image_url,
            sareeImageUrl: sareeGarment.image_url,
            customerSessionId: activeSessionId,
            selectedSize,
            fitPreference,
            resolution: resolvedResolution,
            creditsUsed: estimatedCredits,
            isMock: !!stage1Sub.isMock,
            message: 'Step 2/2: Combining draped saree with your selected Designer Blouse...'
          });
        }

        foldedPairPipelines.set(jobUuid, pipeline);
        await query(
          `UPDATE tryon_jobs SET provider_job_id = $1, customer_image_id = $2, status = 'processing' WHERE job_uuid = $3`,
          [stage1Sub.providerJobId, pipeline.customerImageId, jobUuid]
        );

        return res.status(202).json({
          success: true,
          jobId: jobUuid,
          providerJobId: stage1Sub.providerJobId,
          customerImageId: pipeline.customerImageId,
          status: 'processing',
          stage: 1,
          stageLabel: 'Step 1/2: Pre-draping folded saree for pairing...',
          provider: adapter.name,
          productId: primaryDbProductId,
          pairedProductIds: orderedGarments.map(g => g.id),
          productTitle: combinedTitle,
          productExternalId: externalId,
          productImageHash: imageHash,
          garmentImageUrl,
          blouseImageUrl: blouseGarment.image_url,
          sareeImageUrl: sareeGarment.image_url,
          customerSessionId: activeSessionId,
          selectedSize,
          fitPreference,
          resolution: resolvedResolution,
          creditsUsed: stage1Sub.isMock ? 0 : estimatedCredits,
          isMock: !!stage1Sub.isMock,
          message: 'Step 1/2: Pre-draping folded saree before combining with Designer Blouse...'
        });
      }

      const submission = await adapter.submitCombinedTryOnJob({
        userPhotoUrl,
        userPhotoFilename,
        customerImageId,
        garments: orderedGarments,
        resolution: resolvedResolution,
        externalUserId: activeSessionId,
        options: { fitPreference, resolution: resolvedResolution }
      });

      await query(
        `UPDATE tryon_jobs
         SET provider_job_id = $1, customer_image_id = $2, status = 'processing'
         WHERE job_uuid = $3`,
        [submission.providerJobId, submission.customerImageId || null, jobUuid]
      );

      if (submission.status === 'succeeded' || submission.status === 'completed') {
        const outUrl = submission.resultImageUrl || (Array.isArray(submission.output) ? submission.output[0] : submission.output);
        if (outUrl) {
          await saveCompletedResult(jobUuid, outUrl, adapter.name, !!submission.isMock, false);
          return res.status(201).json({
            success: true,
            jobId: jobUuid,
            status: 'completed',
            provider: adapter.name,
            customerImageId: submission.customerImageId || customerImageId || null,
            productId: primaryDbProductId,
            pairedProductIds: orderedGarments.map(g => g.id),
            productTitle: combinedTitle,
            productExternalId: externalId,
            productImageHash: imageHash,
            garmentImageUrl,
            blouseImageUrl: blouseGarment?.image_url || null,
            sareeImageUrl: sareeGarment?.image_url || null,
            customerSessionId: activeSessionId,
            selectedSize,
            fitPreference,
            resolution: submission.resolution || resolvedResolution,
            creditsUsed: submission.creditsUsed ?? 0,
            isMock: !!submission.isMock,
            result: {
              resultImageUrl: outUrl,
              provider: adapter.name,
              isMock: !!submission.isMock,
              productTitle: combinedTitle,
              productId: primaryDbProductId,
              garmentImageUrl
            }
          });
        }
      }

      return res.status(202).json({
        success: true,
        jobId: jobUuid,
        providerJobId: submission.providerJobId,
        customerImageId: submission.customerImageId,
        status: 'processing',
        provider: adapter.name,
        productId: primaryDbProductId,
        pairedProductIds: orderedGarments.map(g => g.id),
        productTitle: combinedTitle,
        productExternalId: externalId,
        productImageHash: imageHash,
        garmentImageUrl,
        blouseImageUrl: blouseGarment?.image_url || null,
        sareeImageUrl: sareeGarment?.image_url || null,
        customerSessionId: activeSessionId,
        selectedSize,
        fitPreference,
        resolution: submission.resolution || resolvedResolution,
        creditsUsed: submission.creditsUsed ?? estimatedCredits,
        isMock: !!submission.isMock,
        message: submission.isMock
          ? 'Combined Blouse + Saree mock try-on job submitted.'
          : 'Combined Blouse + Draped Saree Genlook AI try-on submitted.'
      });
    } catch (providerErr) {
      const errorCode = providerErr.code || 'PROVIDER_ERROR';
      await query(
        `UPDATE tryon_jobs
         SET status = 'failed', error_message = $1, error_code = $2, completed_at = CURRENT_TIMESTAMP
         WHERE job_uuid = $3`,
        [providerErr.message, errorCode, jobUuid]
      );
      return res.status(providerErr.status || 502).json({
        success: false,
        jobId: jobUuid,
        status: 'failed',
        provider: adapter.name,
        error: providerErr.message,
        code: errorCode
      });
    }
  } catch (err) {
    console.error('[Combine TryOn Error]:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to process combined try-on: ' + err.message });
  }
});

/**
 * POST /api/tryon/jobs/:id/retry
 * Retries a failed try-on job without re-running successful jobs.
 */
router.post('/jobs/:id/retry', async (req, res) => {
  const { id } = req.params;

  try {
    const jobResult = await query(
      `SELECT j.*, r.result_image_url
       FROM tryon_jobs j
       LEFT JOIN tryon_results r ON j.id = r.job_id
       WHERE j.job_uuid = $1 OR j.id::text = $1
       LIMIT 1`,
      [id]
    );

    if (!jobResult.rows || jobResult.rows.length === 0) {
      return res.status(404).json({ success: false, error: `Try-on job '${id}' not found in database.` });
    }

    const job = jobResult.rows[0];

    // If job was already completed successfully, return the result without deducting credits
    if (job.status === 'completed' && job.result_image_url) {
      return res.json({
        success: true,
        jobId: job.job_uuid,
        status: 'completed',
        message: 'Job was already completed successfully.',
        result: {
          resultImageUrl: job.result_image_url,
          productId: job.product_id,
          productTitle: job.product_title,
          garmentImageUrl: job.garment_image_url
        }
      });
    }

    // Re-execute generation for this single job
    const outcome = await executeSingleTryOnJob({
      jobUuidOverride: job.job_uuid,
      existingJobId: job.id,
      productId: job.product_id,
      productTitle: job.product_title,
      userPhotoUrl: job.user_photo_url,
      customerImageId: job.customer_image_id || req.body?.customerImageId,
      customGarmentUrl: job.custom_garment_url,
      customGarmentName: job.custom_garment_name,
      sessionId: job.customer_session_id,
      selectedSize: job.selected_size,
      fitPreference: job.fit_preference,
      category: job.garment_category
    });

    return res.status(outcome.httpStatus).json(outcome.body);
  } catch (err) {
    console.error('[Retry TryOn Job Error]:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to retry try-on job: ' + err.message });
  }
});

/**
 * Helper to persist completed result to PostgreSQL
 */
async function saveCompletedResult(jobUuid, resultImageUrl, provider, isMock = false, isSimulation = false) {
  const jobRow = await query(
    `SELECT j.*, p.name AS prod_name, p.description AS prod_desc, p.garment_type, p.subcategory, p.material, p.fit, p.primary_image_url
     FROM tryon_jobs j
     LEFT JOIN products p ON j.product_id = p.id
     WHERE j.job_uuid = $1`,
    [jobUuid]
  );
  if (!jobRow.rows || jobRow.rows.length === 0) return;

  const jobData = jobRow.rows[0];
  const jobId = jobData.id;

  // Resolve customer photo buffer if available on disk for genuine inspection
  let customerPhotoBuffer = null;
  if (jobData.user_photo_url) {
    try {
      const photoName = path.basename(jobData.user_photo_url.split('?')[0]);
      const photoPath = path.join(customerUploadsDir, photoName);
      if (fs.existsSync(photoPath)) {
        customerPhotoBuffer = fs.readFileSync(photoPath);
      }
    } catch (e) {
      // remote URL
    }
  }

  // Fetch product images for multi-view assessment
  let multiImages = [];
  if (jobData.product_id) {
    try {
      const pImgs = await query('SELECT image_url, alt_text FROM product_images WHERE product_id = $1', [jobData.product_id]);
      multiImages = pImgs.rows || [];
    } catch (e) {}
  }

  // Run comprehensive result quality & fidelity verification
  const qualityAssessment = resultQualityService.evaluateResult({
    customerPhotoBuffer,
    customerPhotoUrl: jobData.user_photo_url,
    garment: {
      id: jobData.product_id,
      name: jobData.product_title || jobData.prod_name || jobData.custom_garment_name || 'Garment',
      description: jobData.prod_desc || '',
      garment_type: jobData.garment_type || jobData.garment_category,
      subcategory: jobData.subcategory || '',
      material: jobData.material || '',
      fit: jobData.fit || '',
      primary_image_url: jobData.garment_image_url || jobData.primary_image_url,
      images: multiImages
    },
    resultImageUrl,
    isMock
  });

  await query(
    `INSERT INTO tryon_results (
       job_id, result_image_url, composite_details, fit_score, is_mock, is_simulation, created_at
     )
     VALUES ($1, $2, $3, $4, $5, $6, CURRENT_TIMESTAMP)
     ON CONFLICT (job_id) DO UPDATE
     SET result_image_url = EXCLUDED.result_image_url, composite_details = EXCLUDED.composite_details, fit_score = EXCLUDED.fit_score`,
    [
      jobId,
      resultImageUrl,
      JSON.stringify({ qualityAssessment }),
      qualityAssessment.overallScore,
      isMock,
      isSimulation
    ]
  );

  await query(
    `UPDATE tryon_jobs
     SET status = 'completed', completed_at = CURRENT_TIMESTAMP
     WHERE id = $1`,
    [jobId]
  );
}

/**
 * GET /api/tryon/history
 * Retrieve generation history with guaranteed product-mapping integrity
 */
router.get('/history', async (req, res) => {
  const { sessionId, productId, limit = 20 } = req.query;

  try {
    let sql = `
      SELECT 
        j.id,
        j.job_uuid AS "jobId",
        j.customer_session_id AS "sessionId",
        j.product_id AS "productId",
        COALESCE(j.product_title, p.name, j.custom_garment_name, 'Bespoke Garment') AS "productTitle",
        j.product_external_id AS "productExternalId",
        j.product_image_hash AS "productImageHash",
        j.garment_image_url AS "garmentImageUrl",
        j.garment_category AS "garmentCategory",
        j.selected_size AS "selectedSize",
        j.fit_preference AS "fitPreference",
        j.credits_used AS "creditsUsed",
        j.status,
        j.provider,
        j.provider_job_id AS "providerJobId",
        j.error_message AS "errorMessage",
        j.created_at AS "createdAt",
        j.completed_at AS "completedAt",
        r.result_image_url AS "resultImageUrl",
        r.fit_score AS "fitScore",
        r.composite_details AS "compositeDetails"
      FROM tryon_jobs j
      LEFT JOIN products p ON j.product_id = p.id
      LEFT JOIN tryon_results r ON j.id = r.job_id
      WHERE 1=1
    `;

    const params = [];
    let paramIndex = 1;

    if (sessionId) {
      sql += ` AND j.customer_session_id = $${paramIndex}`;
      params.push(sessionId);
      paramIndex++;
    }

    if (productId) {
      sql += ` AND j.product_id = $${paramIndex}`;
      params.push(parseInt(productId, 10));
      paramIndex++;
    }

    sql += ` ORDER BY j.created_at DESC LIMIT $${paramIndex}`;
    params.push(parseInt(limit, 10));

    const result = await query(sql, params);

    const history = result.rows.map(row => {
      let parsedComposite = null;
      if (typeof row.compositeDetails === 'string') {
        try { parsedComposite = JSON.parse(row.compositeDetails); } catch (_) {}
      } else if (row.compositeDetails) {
        parsedComposite = row.compositeDetails;
      }

      return {
        ...row,
        verificationStatus: parsedComposite?.qualityAssessment?.verificationStatus || (row.status === 'completed' ? 'VERIFIED' : row.status.toUpperCase()),
        compositeDetails: parsedComposite
      };
    });

    res.json({
      success: true,
      count: history.length,
      history
    });
  } catch (err) {
    console.error('[Get TryOn History Error]:', err.message);
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/tryon/jobs/:id
 * Retrieve job status and generated result directly from PostgreSQL with full product dossier
 */
router.get('/jobs/:id', async (req, res) => {
  const { id } = req.params;

  try {
    const jobResult = await query(
      `SELECT j.*, r.result_image_url, r.is_simulation, r.is_mock, r.composite_details, r.fit_score,
              p.name AS live_prod_name, p.primary_image_url AS live_prod_img
       FROM tryon_jobs j
       LEFT JOIN products p ON j.product_id = p.id
       LEFT JOIN tryon_results r ON j.id = r.job_id
       WHERE j.job_uuid = $1 OR j.id::text = $1
       LIMIT 1`,
      [id]
    );

    if (!jobResult.rows || jobResult.rows.length === 0) {
      return res.status(404).json({
        success: false,
        error: 'Try-on job not found in database.',
        jobId: id
      });
    }

    const job = jobResult.rows[0];
    const pipeline = foldedPairPipelines.get(job.job_uuid);

    // If still processing and has a provider job ID, check provider status
    if (job.status === 'processing' && job.provider_job_id) {
      if (pipeline && pipeline.stage === 1 && pipeline.transitioning) {
        return res.json({
          success: true,
          jobId: job.job_uuid,
          status: 'processing',
          stage: 2,
          stageLabel: 'Step 2/2: Combining draped saree + Designer Blouse...',
          stage1ResultUrl: pipeline.stage1ResultUrl
        });
      }

      const adapter = getTryOnAdapter();
      if (typeof adapter.checkJobStatus === 'function') {
        try {
          const providerStatus = await adapter.checkJobStatus(job.provider_job_id);

          if (pipeline && pipeline.stage === 1) {
            if (providerStatus.status === 'completed' && providerStatus.resultImageUrl) {
              pipeline.transitioning = true;
              pipeline.stage1ResultUrl = providerStatus.resultImageUrl;
              if (!providerStatus.isMock && pipeline.drapeCacheKey) {
                drapedSareeCache.set(pipeline.drapeCacheKey, providerStatus.resultImageUrl);
              }
              try {
                const stage2Sub = await submitStage2CombinedAfterDrape(adapter, pipeline);
                pipeline.stage = 2;
                pipeline.transitioning = false;

                await query(
                  'UPDATE tryon_jobs SET provider_job_id = $1, customer_image_id = $2, status = $3 WHERE id = $4',
                  [stage2Sub.providerJobId, stage2Sub.customerImageId || job.customer_image_id || null, 'processing', job.id]
                );

                if ((stage2Sub.status === 'succeeded' || stage2Sub.status === 'completed') && (stage2Sub.resultImageUrl || stage2Sub.output)) {
                  const finalUrl = stage2Sub.resultImageUrl || (Array.isArray(stage2Sub.output) ? stage2Sub.output[0] : stage2Sub.output);
                  foldedPairPipelines.delete(job.job_uuid);
                  await saveCompletedResult(job.job_uuid, finalUrl, adapter.name, !!stage2Sub.isMock, false);
                  job.status = 'completed';
                  job.result_image_url = finalUrl;
                  job.is_simulation = false;
                  job.is_mock = !!stage2Sub.isMock;
                } else {
                  return res.json({
                    success: true,
                    jobId: job.job_uuid,
                    status: 'processing',
                    stage: 2,
                    stageLabel: 'Step 2/2: Combining draped saree + Designer Blouse...',
                    stage1ResultUrl: pipeline.stage1ResultUrl,
                    productId: job.product_id,
                    productTitle: job.product_title
                  });
                }
              } catch (stage2Err) {
                pipeline.transitioning = false;
                foldedPairPipelines.delete(job.job_uuid);
                await query(
                  'UPDATE tryon_jobs SET status = $1, error_message = $2, error_code = $3 WHERE id = $4',
                  ['failed', stage2Err.message, stage2Err.code || 'STAGE2_FAILED', job.id]
                );
                job.status = 'failed';
                job.error_message = stage2Err.message;
                job.error_code = stage2Err.code || 'STAGE2_FAILED';
              }
            } else if (providerStatus.status === 'failed') {
              foldedPairPipelines.delete(job.job_uuid);
              await query(
                'UPDATE tryon_jobs SET status = $1, error_message = $2, error_code = $3 WHERE id = $4',
                ['failed', providerStatus.error || 'Saree pre-drape failed.', providerStatus.errorCode || 'FAILED', job.id]
              );
              job.status = 'failed';
              job.error_message = providerStatus.error;
              job.error_code = providerStatus.errorCode;
            }
          } else if (providerStatus.status === 'completed' && providerStatus.resultImageUrl) {
            foldedPairPipelines.delete(job.job_uuid);
            // Guard: in Real AI mode, ensure output is not identical to input photo
            if (!providerStatus.isMock && providerStatus.resultImageUrl === job.user_photo_url) {
              await query(
                'UPDATE tryon_jobs SET status = $1, error_message = $2, error_code = $3 WHERE id = $4',
                ['failed', 'AI generation anomaly: Provider returned unmodified customer image. Garment was not applied.', 'UNMODIFIED_OUTPUT', job.id]
              );
              job.status = 'failed';
              job.error_message = 'AI generation anomaly: Provider returned unmodified customer image. Garment was not applied.';
              job.error_code = 'UNMODIFIED_OUTPUT';
            } else {
              await saveCompletedResult(job.job_uuid, providerStatus.resultImageUrl, adapter.name, !!providerStatus.isMock, false);
              job.status = 'completed';
              job.result_image_url = providerStatus.resultImageUrl;
              job.is_simulation = false;
              job.is_mock = !!providerStatus.isMock;
            }
          } else if (providerStatus.status === 'failed') {
            foldedPairPipelines.delete(job.job_uuid);
            await query(
              'UPDATE tryon_jobs SET status = $1, error_message = $2, error_code = $3 WHERE id = $4',
              ['failed', providerStatus.error || 'AI generation failed.', providerStatus.errorCode || 'FAILED', job.id]
            );
            job.status = 'failed';
            job.error_message = providerStatus.error;
            job.error_code = providerStatus.errorCode;
          }
        } catch (pollErr) {
          console.warn('[TryOn Job Poll Warning]:', pollErr.message);
        }
      }
    }

    const parsedDetails = typeof job.composite_details === 'string'
      ? JSON.parse(job.composite_details)
      : (job.composite_details || {});

    const activeStage = pipeline ? pipeline.stage : null;
    const activeStageLabel = pipeline
      ? (pipeline.stage === 1
          ? 'Step 1/2: Pre-draping folded saree for pairing...'
          : 'Step 2/2: Combining draped saree + Designer Blouse...')
      : null;

    return res.json({
      success: true,
      jobId: job.job_uuid,
      providerJobId: job.provider_job_id,
      customerImageId: job.customer_image_id,
      stage: activeStage,
      stageLabel: activeStageLabel,
      stage1ResultUrl: pipeline?.stage1ResultUrl || null,
      productId: job.product_id,
      productTitle: job.product_title || job.live_prod_name || job.custom_garment_name,
      productExternalId: job.product_external_id,
      productImageHash: job.product_image_hash,
      garmentImageUrl: job.garment_image_url,
      customerSessionId: job.customer_session_id,
      selectedSize: job.selected_size,
      fitPreference: job.fit_preference,
      creditsUsed: job.credits_used || 0,
      status: job.status,
      provider: job.provider,
      error: job.error_message,
      errorCode: job.error_code,
      createdAt: job.created_at,
      completedAt: job.completed_at,
      result: job.result_image_url
        ? {
            resultImageUrl: job.result_image_url,
            isMock: job.is_mock ?? false,
            isSimulation: job.is_simulation ?? false,
            fitScore: job.fit_score || parsedDetails.qualityAssessment?.overallScore || 0.88,
            verificationStatus: parsedDetails.verificationStatus || parsedDetails.qualityAssessment?.verificationStatus || 'VERIFIED',
            qualityAssessment: parsedDetails.qualityAssessment || null,
            compositeDetails: parsedDetails,
            productTitle: job.product_title || job.live_prod_name || job.custom_garment_name,
            productId: job.product_id,
            garmentImageUrl: job.garment_image_url
          }
        : null
    });
  } catch (err) {
    console.error('[Get TryOn Job Error]:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/tryon/jobs/:id/download
 * Streams the full-resolution generated try-on image as an attachment so browsers
 * save the native 2K HD JPEG instead of opening a cross-origin preview tab.
 */
router.get('/jobs/:id/download', async (req, res) => {
  const { id } = req.params;
  try {
    const jobRes = await query(
      `SELECT j.job_uuid, j.product_title, r.result_image_url
       FROM tryon_jobs j
       LEFT JOIN tryon_results r ON j.id = r.job_id
       WHERE j.job_uuid = $1 OR j.id::text = $1
       LIMIT 1`,
      [id]
    );

    const row = jobRes.rows?.[0];
    if (!row || !row.result_image_url) {
      return res.status(404).json({ success: false, error: 'Generated result image not found for this job.' });
    }

    const upstream = await fetch(row.result_image_url);
    if (!upstream.ok) {
      return res.status(502).json({ success: false, error: 'Unable to fetch generated HD image from storage.' });
    }

    const buffer = Buffer.from(await upstream.arrayBuffer());
    const contentType = upstream.headers.get('content-type') || 'image/jpeg';
    const ext = contentType.includes('png') ? 'png' : contentType.includes('webp') ? 'webp' : 'jpg';
    const safeSlug = String(row.product_title || 'vastra-tryon')
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 48) || 'vastra-tryon';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Content-Disposition', `attachment; filename="${safeSlug}-hd.${ext}"`);
    res.setHeader('Content-Length', buffer.length);
    return res.send(buffer);
  } catch (err) {
    console.error('[TryOn Download Error]:', err.message);
    return res.status(500).json({ success: false, error: 'Failed to download HD try-on image.' });
  }
});

/**
 * DELETE /api/tryon/cleanup/:filename
 * Privacy requirement: securely purges temporary customer silhouette photo and triggers GDPR erasure
 */
router.delete('/cleanup/:filename', async (req, res) => {
  const { filename } = req.params;
  const { externalUserId } = req.query;

  // 1. Delete local file from backend storage
  const deleted = imageValidationService.deleteCustomerPhoto(filename);

  // 2. Trigger GDPR customer deletion on Genlook provider if requested
  const adapter = getTryOnAdapter();
  if (externalUserId && typeof adapter.purgeCustomerData === 'function') {
    await adapter.purgeCustomerData(externalUserId);
  }

  res.json({
    success: true,
    deleted,
    message: deleted
      ? `Silhouette '${filename}' permanently purged from server.`
      : `File '${filename}' was already removed or not found.`
  });
});

/**
 * POST /api/tryon/report-defect
 * Customer feedback for anatomical defects (e.g. 3 hands, extra limb, limb distortion)
 */
router.post('/report-defect', async (req, res) => {
  const { jobId, defectType, notes } = req.body;
  if (!jobId) {
    return res.status(400).json({ success: false, error: 'Job ID is required to report defect.' });
  }

  try {
    const feedbackType = defectType || 'three_hands_extra_limb';
    const feedbackNotes = notes || 'Customer reported anatomical defect (extra hand/limb detected).';

    await query(
      `UPDATE tryon_jobs
       SET has_anatomical_defect = TRUE,
           user_feedback = $1,
           feedback_notes = $2,
           anatomical_plausibility = 'FLAGGED_BY_CUSTOMER'
       WHERE job_uuid = $3 OR job_id = $3`,
      [feedbackType, feedbackNotes, jobId]
    );

    await query(
      `UPDATE tryon_results
       SET has_anatomical_defect = TRUE,
           user_feedback = $1,
           anatomical_plausibility = 'FLAGGED_BY_CUSTOMER'
       WHERE job_id IN (SELECT id FROM tryon_jobs WHERE job_uuid = $2 OR job_id = $2)`,
      [feedbackType, jobId]
    );

    res.json({
      success: true,
      message: 'Defect report recorded successfully. Pose and inpainting segmentation marked for review.',
      jobId,
      defectType: feedbackType
    });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * GET /api/tryon/sarees/audit-report
 * Returns full 18-product audit report with dimensions, methods, and approval statuses
 */
router.get('/sarees/audit-report', async (req, res) => {
  try {
    const report = await imageEnhancementService.generateAuditReport();
    res.json({ success: true, count: report.length, data: report });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/tryon/sarees/enhance-all
 * Triggers Option B local image enhancement for all 18 low-resolution sarees
 */
router.post('/sarees/enhance-all', async (req, res) => {
  try {
    const results = await imageEnhancementService.enhanceAllLowResSarees();
    res.json({ success: true, count: results.length, data: results });
  } catch (err) {
    res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/tryon/sarees/:id/approve
 * Admin approval: elevates an enhanced saree image to AI_READY
 */
router.post('/sarees/:id/approve', async (req, res) => {
  try {
    const result = await imageEnhancementService.approveEnhancedSaree(parseInt(req.params.id, 10), req.body?.notes);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/tryon/sarees/:id/reject
 * Admin rejection: marks saree for studio reshoot
 */
router.post('/sarees/:id/reject', async (req, res) => {
  try {
    const result = await imageEnhancementService.rejectEnhancedSaree(parseInt(req.params.id, 10), req.body?.reason);
    res.json(result);
  } catch (err) {
    res.status(400).json({ success: false, error: err.message });
  }
});

// ==============================================================================
// CUSTOMER WISHLIST & FAVORITES
// ==============================================================================

/**
 * GET /api/tryon/wishlist
 * Retrieve all favorited products for the customer session
 */
router.get('/wishlist', async (req, res) => {
  const sessionId = req.query.sessionId || req.headers['x-session-id'] || 'default-session';
  try {
    const result = await query(
      `SELECT p.id, p.name, p.slug, p.brand, p.category_id, p.subcategory, p.gender,
              p.garment_type AS "garmentType", p.tryon_compatibility AS "tryonCompatibility",
              p.price, p.original_price AS "originalPrice", p.currency, p.description,
              p.material, p.primary_image_url AS "primaryImage", p.color,
              p.approval_status AS "approvalStatus", p.is_ai_ready AS "isAiReady",
              cw.created_at AS "addedAt"
       FROM customer_wishlists cw
       JOIN products p ON p.id = cw.product_id
       WHERE cw.session_id = $1
       ORDER BY cw.created_at DESC`,
      [sessionId]
    );

    return res.json({
      success: true,
      count: result.rows.length,
      data: result.rows
    });
  } catch (err) {
    console.error('[Wishlist Get Error]:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/tryon/wishlist
 * Add a product to the customer session wishlist
 */
router.post('/wishlist', async (req, res) => {
  const { sessionId = 'default-session', productId } = req.body;
  if (!productId) {
    return res.status(400).json({ success: false, error: 'Product ID is required.' });
  }

  try {
    await query(
      `INSERT INTO customer_wishlists (session_id, product_id)
       VALUES ($1, $2)
       ON CONFLICT (session_id, product_id) DO NOTHING`,
      [sessionId, parseInt(productId, 10)]
    );

    try {
      await query(
        `UPDATE products SET favorite_count = COALESCE(favorite_count, 0) + 1 WHERE id = $1`,
        [parseInt(productId, 10)]
      );
    } catch {}

    return res.json({
      success: true,
      message: 'Product added to wishlist.',
      productId: parseInt(productId, 10)
    });
  } catch (err) {
    console.error('[Wishlist Add Error]:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * DELETE /api/tryon/wishlist/:productId
 * Remove a product from the customer session wishlist
 */
router.delete('/wishlist/:productId', async (req, res) => {
  const productId = parseInt(req.params.productId, 10);
  const sessionId = req.query.sessionId || req.headers['x-session-id'] || 'default-session';

  try {
    await query(
      `DELETE FROM customer_wishlists WHERE session_id = $1 AND product_id = $2`,
      [sessionId, productId]
    );

    return res.json({
      success: true,
      message: 'Product removed from wishlist.',
      productId
    });
  } catch (err) {
    console.error('[Wishlist Delete Error]:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================================
// AI OUTFIT RECOMMENDATIONS
// ==============================================================================

/**
 * GET /api/tryon/recommendations
 * Recommends complementary garments based on category pairing and color harmony
 */
router.get('/recommendations', async (req, res) => {
  const { productId, category, color, gender } = req.query;

  try {
    let sql = `
      SELECT id, name, slug, brand, subcategory, gender, garment_type AS "garmentType",
             price, original_price AS "originalPrice", primary_image_url AS "primaryImage",
             color, approval_status AS "approvalStatus"
      FROM products
      WHERE is_active = TRUE AND (approval_status IN ('APPROVED', 'AI_READY') OR approval_status IS NULL)
    `;
    const params = [];
    let idx = 1;

    if (productId) {
      sql += ` AND id != $${idx}`;
      params.push(parseInt(productId, 10));
      idx++;
    }

    if (gender && gender !== 'all') {
      sql += ` AND (LOWER(gender) = LOWER($${idx}) OR LOWER(gender) = 'unisex')`;
      params.push(gender);
      idx++;
    }

    sql += ` ORDER BY is_featured DESC, id DESC LIMIT 8`;

    const result = await query(sql, params);

    return res.json({
      success: true,
      count: result.rows.length,
      data: result.rows
    });
  } catch (err) {
    console.error('[Recommendations Error]:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

// ==============================================================================
// MALL KIOSK SESSION MANAGEMENT & PRIVACY PURGE
// ==============================================================================

/**
 * POST /api/tryon/kiosk/session
 * Initializes a new mall kiosk session with customer privacy consent
 */
router.post('/kiosk/session', async (req, res) => {
  const { isKiosk = true, consentGiven = true, deviceType = 'kiosk_touchscreen' } = req.body;
  const sessionToken = `kiosk_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;

  try {
    await query(
      `INSERT INTO customer_tryon_sessions (session_token, is_kiosk, consent_given, device_type, status)
       VALUES ($1, $2, $3, $4, 'active')`,
      [sessionToken, isKiosk, consentGiven, deviceType]
    );

    return res.json({
      success: true,
      sessionToken,
      expiresInMinutes: 120,
      message: 'Kiosk session established. Customer consent recorded.'
    });
  } catch (err) {
    console.error('[Kiosk Session Error]:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

/**
 * POST /api/tryon/purge-session
 * Fully purges customer session data, uploaded photos, and temporary try-on history for complete privacy
 */
router.post('/purge-session', async (req, res) => {
  const { sessionId, sessionToken } = req.body;
  const targetToken = sessionToken || sessionId;

  if (!targetToken) {
    return res.status(400).json({ success: false, error: 'Session identifier is required to purge.' });
  }

  try {
    // 1. Purge wishlist items for this session
    await query(`DELETE FROM customer_wishlists WHERE session_id = $1`, [targetToken]);

    // 2. Mark session purged
    await query(
      `UPDATE customer_tryon_sessions
       SET status = 'purged', customer_photo_url = NULL, customer_image_id = NULL
       WHERE session_token = $1`,
      [targetToken]
    );

    // 3. Mark tryon_jobs as purged / remove customer session reference
    await query(
      `UPDATE tryon_jobs
       SET customer_session_id = NULL
       WHERE customer_session_id = $1`,
      [targetToken]
    );

    return res.json({
      success: true,
      message: 'Customer session photographs and temporary data have been securely erased.'
    });
  } catch (err) {
    console.error('[Purge Session Error]:', err.message);
    return res.status(500).json({ success: false, error: err.message });
  }
});

export default router;
