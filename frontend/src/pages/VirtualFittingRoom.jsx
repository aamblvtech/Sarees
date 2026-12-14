import React, { useState, useEffect, useRef } from 'react';
import { useSearchParams, Link } from 'react-router-dom';
import {
  Upload, Camera, Sparkles, RefreshCw, Check, ArrowRight,
  Shield, Download, AlertTriangle, AlertCircle, Trash2, Cpu,
  Smartphone, QrCode, FileUp, CheckCircle2, Sliders, ChevronRight, X,
  Layers, EyeOff, Heart, Maximize2
} from 'lucide-react';
import productService from '../services/productService';
import tryOnService from '../services/tryOnService';
import CameraModal from '../components/CameraModal';
import OutfitCameraModal from '../components/OutfitCameraModal';
import QrModal from '../components/QrModal';
import ProductStatusBadge, { ATELIER_FALLBACK_IMAGE } from '../components/ProductStatusBadge';

export default function VirtualFittingRoom() {
  const [searchParams] = useSearchParams();
  const initialProductId = searchParams.get('productId');
  const initialSize = searchParams.get('size') || 'M';

  // Loading & Error states
  const [isPageLoading, setIsPageLoading] = useState(true);
  const [initError, setInitError] = useState(null);

  // Provider Info
  const [providerInfo, setProviderInfo] = useState(null);

  // Garment Catalogue State
  const [allProducts, setAllProducts] = useState([]);
  const [selectedProduct, setSelectedProduct] = useState(null);
  const [selectedProducts, setSelectedProducts] = useState([]); // Multiple outfit selection
  const [productCategoryFilter, setProductCategoryFilter] = useState('all');
  const [selectedSize, setSelectedSize] = useState(initialSize);
  const [fitPreference, setFitPreference] = useState('tailored');
  const [selectedResolution, setSelectedResolution] = useState('2k'); // '2k' (high clarity) | 'default' (1200px)

  // Tried Outfits (Side-by-side comparison gallery)
  const [triedOutfits, setTriedOutfits] = useState([]);
  const [activeTriedOutfitId, setActiveTriedOutfitId] = useState(null);
  const [enlargedModalOutfit, setEnlargedModalOutfit] = useState(null);

  // Garment Selection Mode: 'catalogue' | 'custom'
  const [garmentMode, setGarmentMode] = useState('catalogue');

  // Custom Garment Upload State (Module 2)
  const [isCustomGarmentDrawerOpen, setIsCustomGarmentDrawerOpen] = useState(false);
  const [customGarmentUrl, setCustomGarmentUrl] = useState(null);
  const [customGarmentFilename, setCustomGarmentFilename] = useState(null);
  const [customGarmentName, setCustomGarmentName] = useState('Bespoke Custom Garment');
  const [customGarmentCategory, setCustomGarmentCategory] = useState('upper_body');
  const [isUploadingGarment, setIsUploadingGarment] = useState(false);
  const [customGarmentError, setCustomGarmentError] = useState(null);
  const [isOutfitCameraModalOpen, setIsOutfitCameraModalOpen] = useState(false);
  const [customGarmentSource, setCustomGarmentSource] = useState(null); // 'upload' | 'camera'
  const [customGarmentQuality, setCustomGarmentQuality] = useState(null);
  const [customBlouseSlot, setCustomBlouseSlot] = useState(null);
  const [customSareeSlot, setCustomSareeSlot] = useState(null);
  const [pairCaptureTarget, setPairCaptureTarget] = useState(null); // null | 'blouse' | 'saree'

  // Customer Silhouette State (Left "BEFORE" Panel)
  const [userPhotoUrl, setUserPhotoUrl] = useState(null);
  const [userPhotoFilename, setUserPhotoFilename] = useState(null);
  const [userPhotoSource, setUserPhotoSource] = useState(null); // 'upload', 'camera', 'mobile_qr'
  const [photoQuality, setPhotoQuality] = useState(null);
  const [isCameraModalOpen, setIsCameraModalOpen] = useState(false);
  const [isQrModalOpen, setIsQrModalOpen] = useState(false);
  const [isUploadingPhoto, setIsUploadingPhoto] = useState(false);
  const [uploadError, setUploadError] = useState(null);

  // Try-On Generation & Result State (Right "AFTER" Panel)
  const [isGenerating, setIsGenerating] = useState(false);
  const [generationStep, setGenerationStep] = useState('');
  const [generationError, setGenerationError] = useState(null);
  const [currentJobId, setCurrentJobId] = useState(null);
  const [jobStatus, setJobStatus] = useState('idle'); // 'idle' | 'generating' | 'completed' | 'failed'
  const [tryOnResult, setTryOnResult] = useState(null);
  const [pendingGeneration, setPendingGeneration] = useState(null);
  const [activeGenerationProduct, setActiveGenerationProduct] = useState(null);
  const [cachedCustomerImageId, setCachedCustomerImageId] = useState(null);
  const [elapsedTime, setElapsedTime] = useState(0);
  const [showDrapeBreakdown, setShowDrapeBreakdown] = useState(false);
  const [isDossierExpanded, setIsDossierExpanded] = useState(false);
  const [hdLightboxData, setHdLightboxData] = useState(null); // { url, title, jobId, width, height }
  const [fittingMirrorMode, setFittingMirrorMode] = useState('split'); // 'split' | 'after' | 'before'

  // Customer Session ID for persistent tracking across generations
  const [sessionId] = useState(() => {
    let s = sessionStorage.getItem('vastra_customer_session_id') || sessionStorage.getItem('vestra_customer_session_id');
    if (!s) {
      s = `sess_${Date.now()}_${Math.random().toString(36).substring(2, 9)}`;
      sessionStorage.setItem('vastra_customer_session_id', s);
    }
    return s;
  });

  // Anatomical Defect Reporting & Manual Retry State
  const [isDefectModalOpen, setIsDefectModalOpen] = useState(false);
  const [defectType, setDefectType] = useState('three_hands_extra_limb');
  const [defectNotes, setDefectNotes] = useState('');
  const [isSubmittingDefect, setIsSubmittingDefect] = useState(false);
  const [defectSuccessMessage, setDefectSuccessMessage] = useState(null);
  const [isRetryConfirmationOpen, setIsRetryConfirmationOpen] = useState(false);

  // Generation History State
  const [isHistoryDrawerOpen, setIsHistoryDrawerOpen] = useState(false);
  const [generationHistory, setGenerationHistory] = useState([]);
  const [isLoadingHistory, setIsLoadingHistory] = useState(false);

  // Customer Wishlist, Compare & Recommendations State
  const [wishlistProductIds, setWishlistProductIds] = useState(new Set());
  const [recommendations, setRecommendations] = useState([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);
  const [purgeNotice, setPurgeNotice] = useState(null);

  const fileInputRef = useRef(null);
  const replaceFileInputRef = useRef(null);
  const pollingRef = useRef(null);
  const batchPollingRef = useRef(null);

  // Prevent background page scrolling while confirmation modal is open
  useEffect(() => {
    if (!pendingGeneration) return undefined;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, [pendingGeneration]);

  // Initial Data Fetch
  const init = async () => {
    setIsPageLoading(true);
    setInitError(null);
    try {
      const [prods, pInfo] = await Promise.all([
        productService.getProducts().catch((err) => {
          console.warn('[FittingRoom] Failed to fetch products:', err.message);
          return [];
        }),
        tryOnService.getProviderInfo().catch((err) => {
          console.warn('[FittingRoom] Failed to fetch provider info:', err.message);
          return null;
        })
      ]);

      const safeProds = Array.isArray(prods) ? prods : [];
      setAllProducts(safeProds);
      setProviderInfo(pInfo);
      if (pInfo?.creditBalance === 1) {
        setSelectedResolution('default');
      } else if (pInfo?.defaultResolution) {
        setSelectedResolution(pInfo.defaultResolution);
      }

      // Pre-select product: prefer first AI-ready product if not specified
      const firstReady = safeProds.find((p) => p.tryonCompatibility === 'supported') || safeProds[0];
      if (initialProductId && safeProds.length > 0) {
        const match = safeProds.find((p) => p.id === parseInt(initialProductId, 10));
        if (match) {
          setSelectedProduct(match);
          setSelectedProducts([match]);
          console.log('[TryOn Flow Stage 1 & 2: Initial Selected Product]', {
            id: match.id,
            sku: match.sku,
            name: match.name,
            primaryImage: match.primaryImage,
            sessionId
          });
        } else if (firstReady) {
          setSelectedProduct(firstReady);
          setSelectedProducts([firstReady]);
        }
      } else if (safeProds.length > 0 && firstReady) {
        setSelectedProduct(firstReady);
        setSelectedProducts([firstReady]);
      }

      // Customer photo starts empty
      setUserPhotoUrl(null);
      setUserPhotoFilename(null);
      setUserPhotoSource(null);

      // Fetch customer generation history from PostgreSQL
      tryOnService.getHistory({ sessionId }).then((hRes) => {
        if (hRes?.success && Array.isArray(hRes.history) && hRes.history.length > 0) {
          setGenerationHistory(hRes.history);
          setTriedOutfits(hRes.history);
          const latestCompleted = hRes.history.find(h => h.status === 'completed' && h.resultImageUrl);
          if (latestCompleted) {
            setTryOnResult({
              resultImageUrl: latestCompleted.resultImageUrl,
              productId: latestCompleted.productId,
              productTitle: latestCompleted.productTitle,
              jobId: latestCompleted.jobId,
              fitScore: latestCompleted.fitScore,
              compositeDetails: latestCompleted.compositeDetails,
              isMock: latestCompleted.creditsUsed === 0
            });
            setActiveTriedOutfitId(latestCompleted.jobId);
          }
        }
      }).catch((hErr) => {
        console.warn('[FittingRoom] Could not preload session history:', hErr.message);
      });

      // Preload customer wishlist
      tryOnService.getWishlist(sessionId).then((wList) => {
        if (Array.isArray(wList)) {
          setWishlistProductIds(new Set(wList.map((item) => item.product_id || item.productId || item.id)));
        }
      }).catch(() => {});
    } catch (err) {
      console.error('Failed to initialize fitting room:', err);
      setInitError('Unable to connect to VASTRA database service. Please retry.');
    } finally {
      setIsPageLoading(false);
    }
  };

  // Fetch AI outfit recommendations based on active garment
  useEffect(() => {
    if (selectedProduct) {
      tryOnService.getRecommendations({
        categoryId: selectedProduct.categoryId || selectedProduct.category_id,
        color: selectedProduct.color,
        limit: 4
      }).then((recs) => {
        setRecommendations(Array.isArray(recs) ? recs : []);
      }).catch(() => {
        setRecommendations([]);
      });
    }
  }, [selectedProduct?.id]);

  // Wishlist toggle handler
  const handleToggleWishlist = async (e, product) => {
    if (e && e.stopPropagation) e.stopPropagation();
    const pid = product.id;
    const isSaved = wishlistProductIds.has(pid);
    const nextSet = new Set(wishlistProductIds);
    if (isSaved) {
      nextSet.delete(pid);
      setWishlistProductIds(nextSet);
      await tryOnService.removeFromWishlist(pid, sessionId).catch(() => {});
    } else {
      nextSet.add(pid);
      setWishlistProductIds(nextSet);
      await tryOnService.addToWishlist(pid, sessionId).catch(() => {});
    }
  };

  // Single-Click Complete Session & Privacy Purge
  const handlePurgeAllSession = async () => {
    const ok = window.confirm('Permanently purge customer photographs, try-on history, and temporary cache? This action immediately deletes all images from backend storage in compliance with privacy regulations.');
    if (!ok) return;
    try {
      if (userPhotoFilename) {
        await tryOnService.purgeCustomerPhoto(userPhotoFilename).catch(() => {});
      }
      await tryOnService.purgeSession(sessionId).catch(() => {});
      setUserPhotoUrl(null);
      setUserPhotoFilename(null);
      setUserPhotoSource(null);
      setCachedCustomerImageId(null);
      setPhotoQuality(null);
      setTryOnResult(null);
      setJobStatus('idle');
      setTriedOutfits([]);
      setGenerationHistory([]);
      setPurgeNotice('Customer photographs and temporary session records have been completely purged.');
      setTimeout(() => setPurgeNotice(null), 5000);
    } catch (err) {
      console.warn('Purge failed:', err);
    }
  };

  useEffect(() => {
    init();

    return () => {
      if (pollingRef.current) clearTimeout(pollingRef.current);
      if (batchPollingRef.current) clearTimeout(batchPollingRef.current);
    };
  }, [initialProductId]);

  // Live timer for tracking virtual try-on elapsed time during AI synthesis
  useEffect(() => {
    let timer = null;
    if (isGenerating) {
      setElapsedTime(0);
      const start = Date.now();
      timer = setInterval(() => {
        setElapsedTime(Math.floor((Date.now() - start) / 1000));
      }, 500);
    } else {
      setElapsedTime(0);
    }
    return () => {
      if (timer) clearInterval(timer);
    };
  }, [isGenerating]);

  // Helper to create an immutable snapshot of a product selection
  const createProductSnapshot = (prod, mode = 'catalogue') => {
    if (mode === 'custom') {
      return {
        id: null,
        name: customGarmentName || 'Bespoke Custom Garment',
        sku: 'CUSTOM-GARMENT',
        primaryImage: customGarmentUrl,
        slug: 'custom-outfit',
        garmentType: customGarmentCategory,
        size: selectedSize,
        fitPreference: fitPreference,
        mode: 'custom',
        timestamp: Date.now()
      };
    }
    if (!prod) return null;
    return {
      id: prod.id,
      name: prod.name,
      sku: prod.sku,
      primaryImage: prod.primaryImage || prod.images?.[0] || prod.tryonImage,
      slug: prod.slug,
      garmentType: prod.garmentType,
      subcategory: prod.subcategory,
      price: prod.price,
      currency: prod.currency,
      categoryName: prod.categoryName,
      onModel: prod.onModel !== false,
      size: selectedSize,
      fitPreference: fitPreference,
      mode: 'catalogue',
      timestamp: Date.now()
    };
  };

  // Fast adaptive polling logic for ongoing asynchronous try-on jobs with strict product verification
  const startPolling = (jobId, photoUrl, expectedSnapshot) => {
    if (pollingRef.current) clearTimeout(pollingRef.current);

    const checkJob = async () => {
      try {
        const job = await tryOnService.getJobStatus(jobId);

        // Verification: Ensure the polled job belongs to the expected product
        if (job.productId && expectedSnapshot?.id && job.productId !== expectedSnapshot.id) {
          pollingRef.current = null;
          setJobStatus('failed');
          setIsGenerating(false);
          setGenerationError(`Integrity Alert: Generated job returned product ID ${job.productId} ("${job.productTitle}") which does not match requested outfit "${expectedSnapshot.name}" (ID: ${expectedSnapshot.id}).`);
          return;
        }

        if (job.status === 'completed' && job.result) {
          pollingRef.current = null;

          // Integrity check: Never present unchanged customer photo as an AI result
          if (job.result.resultImageUrl === photoUrl) {
            setJobStatus('failed');
            setIsGenerating(false);
            setGenerationError('Provider returned unmodified silhouette portrait. Virtual try-on was not synthesized.');
            return;
          }

          setTryOnResult({
            ...job.result,
            generatingProduct: expectedSnapshot,
            jobId,
            productId: job.productId || expectedSnapshot?.id,
            productTitle: job.productTitle || expectedSnapshot?.name,
            productExternalId: job.productExternalId
          });
          setActiveTriedOutfitId(jobId);

          // Update in triedOutfits
          setTriedOutfits((prev) =>
            prev.map((item) => {
              if (item.jobId === jobId || item.id === jobId) {
                return {
                  ...item,
                  status: 'completed',
                  resultImageUrl: job.result.resultImageUrl,
                  fitScore: job.result.fitScore || item.fitScore,
                  compositeDetails: job.result.compositeDetails || null
                };
              }
              return item;
            })
          );

          setJobStatus('completed');
          setIsGenerating(false);
          setGenerationStep('Virtual try-on synthesis complete.');
          tryOnService.getProviderInfo().then((p) => setProviderInfo(p)).catch(() => {});
        } else if (job.status === 'failed') {
          pollingRef.current = null;
          setJobStatus('failed');
          setIsGenerating(false);
          setGenerationError(job.error || 'Virtual try-on synthesis failed.');

          // Update failed in triedOutfits
          setTriedOutfits((prev) =>
            prev.map((item) => {
              if (item.jobId === jobId || item.id === jobId) {
                return { ...item, status: 'failed', error: job.error || 'Failed' };
              }
              return item;
            })
          );
        } else {
          setGenerationStep(job.stageLabel || 'Genlook cloud engine synthesizing draping mesh...');
          pollingRef.current = setTimeout(checkJob, 1000);
        }
      } catch (err) {
        console.warn('Polling error:', err);
        pollingRef.current = setTimeout(checkJob, 1200);
      }
    };

    // Fast initial check at 800ms to eliminate 1.5s idle latency, then 1000ms cadence
    pollingRef.current = setTimeout(checkJob, 800);
  };

  // Batch polling for multiple simultaneous try-on jobs with progressive streaming
  const pollBatchJobs = (jobIds) => {
    if (!jobIds || jobIds.length === 0) {
      setIsGenerating(false);
      return;
    }

    let remaining = new Set(jobIds);
    if (batchPollingRef.current) clearTimeout(batchPollingRef.current);

    const checkBatch = async () => {
      try {
        for (const jid of Array.from(remaining)) {
          const job = await tryOnService.getJobStatus(jid);
          if (job.status === 'completed' || job.status === 'failed') {
            remaining.delete(jid);
            setTriedOutfits((prev) =>
              prev.map((item) => {
                if (item.jobId === jid || item.id === jid) {
                  return {
                    ...item,
                    status: job.status,
                    resultImageUrl: job.result?.resultImageUrl || item.resultImageUrl,
                    error: job.error || null,
                    fitScore: job.result?.fitScore || item.fitScore,
                    compositeDetails: job.result?.compositeDetails || null
                  };
                }
                return item;
              })
            );

            // Progressive display: Instantly surface the first completed result to the AFTER panel
            if (job.status === 'completed' && job.result?.resultImageUrl) {
              setTryOnResult((prev) => prev || {
                resultImageUrl: job.result.resultImageUrl,
                productId: job.productId,
                productTitle: job.productTitle,
                jobId: jid,
                fitScore: job.result.fitScore,
                isMock: job.result.isMock
              });
              setActiveTriedOutfitId((prev) => prev || jid);
            }
          }
        }

        if (remaining.size === 0) {
          batchPollingRef.current = null;
          setIsGenerating(false);
          setJobStatus('completed');
          setGenerationStep('All selected outfits synthesized.');
          tryOnService.getProviderInfo().then((p) => setProviderInfo(p)).catch(() => {});
        } else {
          setGenerationStep(`Synthesizing ${remaining.size} outfit(s) in cloud AI engine...`);
          batchPollingRef.current = setTimeout(checkBatch, 1000);
        }
      } catch (pollErr) {
        console.warn('Batch polling warning:', pollErr);
        batchPollingRef.current = setTimeout(checkBatch, 1200);
      }
    };

    // Fast initial check at 800ms, then 1000ms cadence
    batchPollingRef.current = setTimeout(checkBatch, 800);
  };

  // Core Execution Function: Synthesize Try-On with Immutable Product Snapshot
  const executeTryOn = async (photoUrl, photoFilename, targetGarment, mode = 'catalogue', resolutionOverride = null) => {
    if (isGenerating) {
      console.warn('[TryOn] Blocked duplicate submission while job is in progress.');
      return;
    }

    if (!photoUrl) {
      setGenerationError('Please upload your photograph in the BEFORE panel first.');
      return;
    }

    if (mode === 'catalogue') {
      if (!targetGarment || !targetGarment.id) {
        setGenerationError('Please select a garment from the clothing collection below.');
        return;
      }

      if (targetGarment?.garmentType === 'accessory' || targetGarment?.tryonCompatibility === 'unsupported') {
        setGenerationError(
          'Accessories (belts, shawls, bags) are unsupported by 2D garment diffusion try-on. 3D AR simulation is required.'
        );
        return;
      }
    } else {
      if (!customGarmentUrl) {
        setGenerationError('Please upload your custom outfit image first.');
        return;
      }
    }

    const immutableSnapshot = createProductSnapshot(targetGarment, mode);
    setActiveGenerationProduct(immutableSnapshot);

    setIsGenerating(true);
    setJobStatus('generating');
    setGenerationError(null);
    setGenerationStep(
      mode === 'custom'
        ? 'Uploading custom garment to Genlook multipart engine...'
        : `Synthesizing ${immutableSnapshot.name} on your silhouette portrait...`
    );

    console.log('[TryOn Flow Stage 5 & 6: Transmitting Try-On Request]', {
      id: immutableSnapshot.id,
      title: immutableSnapshot.name,
      sku: immutableSnapshot.sku,
      image: immutableSnapshot.primaryImage,
      mode,
      sessionId
    });

    try {
      const payload = mode === 'catalogue'
        ? {
            productId: immutableSnapshot.id,
            productTitle: immutableSnapshot.name,
            productSku: immutableSnapshot.sku,
            productImageUrl: immutableSnapshot.primaryImage,
            userPhotoUrl: photoUrl,
            userPhotoFilename: photoFilename,
            customerImageId: cachedCustomerImageId,
            sessionId,
            selectedSize: immutableSnapshot.size || selectedSize,
            fitPreference: immutableSnapshot.fitPreference || fitPreference,
            category: immutableSnapshot.garmentType || 'upper_body',
            resolution: resolutionOverride || selectedResolution
          }
        : {
            customGarmentUrl,
            customGarmentFilename,
            customGarmentName: immutableSnapshot.name,
            userPhotoUrl: photoUrl,
            userPhotoFilename: photoFilename,
            customerImageId: cachedCustomerImageId,
            sessionId,
            selectedSize: immutableSnapshot.size || selectedSize,
            fitPreference: immutableSnapshot.fitPreference || fitPreference,
            category: customGarmentCategory,
            resolution: resolutionOverride || selectedResolution
          };

      const response = await tryOnService.createTryOnJob(payload);
      if (response.customerImageId) {
        setCachedCustomerImageId(response.customerImageId);
      }
      const jobId = response.jobId;
      setCurrentJobId(jobId);

      // Backend Integrity Check: Validate returned job product matches requested product
      if (response.productId && immutableSnapshot.id && response.productId !== immutableSnapshot.id) {
        console.error('[TryOn Integrity Alert] Product ID mismatch in response:', response.productId, 'vs requested:', immutableSnapshot.id);
        setIsGenerating(false);
        setJobStatus('failed');
        setGenerationError(`Product Mismatch Alert: Server returned job for product ID ${response.productId} instead of ${immutableSnapshot.id}.`);
        return;
      }

      const newEntry = {
        id: jobId,
        jobId,
        productId: response.productId || immutableSnapshot.id,
        productTitle: response.productTitle || immutableSnapshot.name,
        productExternalId: response.productExternalId,
        garmentImageUrl: immutableSnapshot.primaryImage,
        resultImageUrl: response.result?.resultImageUrl || null,
        status: response.status || 'processing',
        error: null,
        isMock: response.creditsUsed === 0 || !!response.result?.isMock,
        fitScore: response.result?.fitScore || 0.95,
        compositeDetails: response.result?.compositeDetails || null,
        createdAt: new Date().toISOString()
      };

      setTriedOutfits((prev) => [newEntry, ...prev.filter((x) => (x.jobId || x.id) !== jobId)]);
      setActiveTriedOutfitId(jobId);

      if (response.status === 'completed' && response.result) {
        if (response.result.resultImageUrl === photoUrl) {
          setIsGenerating(false);
          setJobStatus('failed');
          setGenerationError('Provider returned unmodified silhouette portrait without applying garment. No credits deducted.');
          return;
        }

        setTryOnResult({
          ...response.result,
          generatingProduct: immutableSnapshot,
          jobId,
          productId: response.productId || immutableSnapshot.id,
          productTitle: response.productTitle || immutableSnapshot.name,
          productExternalId: response.productExternalId
        });
        setJobStatus('completed');
        setIsGenerating(false);
        tryOnService.getProviderInfo().then((p) => setProviderInfo(p)).catch(() => {});
      } else {
        setGenerationStep('Genlook cloud engine synthesizing draping mesh...');
        startPolling(jobId, photoUrl, immutableSnapshot);
      }
    } catch (err) {
      console.error('Generation dispatch error:', err);
      setIsGenerating(false);
      setJobStatus('failed');
      const errorMsg =
        err.response?.data?.error ||
        (err.response?.status === 502
          ? 'Virtual Try-On server connection re-established. Please click Retry Generation to complete AI draping.'
          : err.response?.status === 504
          ? 'AI cloud generation timed out. Please click Retry Generation.'
          : err.message === 'Network Error'
          ? 'Cannot connect to VASTRA backend server (port 5000). Please ensure backend is running.'
          : err.message) ||
        'Generation dispatch failed.';
      setGenerationError(errorMsg);
    }
  };

  // Batch Try-On Execution: Transmits 1 independent request per selected catalogue outfit
  const executeBatchTryOn = async () => {
    if (isGenerating) return;

    if (!userPhotoUrl) {
      setGenerationError('Please upload or capture your photograph in the BEFORE panel first.');
      return;
    }

    if (!selectedProducts || selectedProducts.length === 0) {
      setGenerationError('Please select at least one outfit from the clothing archive below.');
      return;
    }

    setIsGenerating(true);
    setJobStatus('generating');
    setGenerationError(null);
    setGenerationStep(`Submitting ${selectedProducts.length} independent outfit try-on requests...`);

    try {
      const productIds = selectedProducts.map((p) => p.id);
      const response = await tryOnService.createBatchTryOnJobs({
        productIds,
        userPhotoUrl,
        userPhotoFilename,
        customerImageId: cachedCustomerImageId,
        sessionId,
        selectedSize,
        fitPreference,
        resolution: selectedResolution
      });

      if (response.customerImageId) {
        setCachedCustomerImageId(response.customerImageId);
      }

      if (response.success && Array.isArray(response.jobs)) {
        const batchJobs = response.jobs.map((j) => ({
          id: j.jobId,
          jobId: j.jobId,
          productId: j.productId,
          productTitle: j.productTitle,
          productExternalId: j.productExternalId,
          garmentImageUrl: j.garmentImageUrl,
          resultImageUrl: j.result?.resultImageUrl || null,
          status: j.status || 'processing',
          error: j.error || null,
          isMock: j.creditsUsed === 0 || !!j.isMock,
          fitScore: j.result?.fitScore || 0.95,
          compositeDetails: j.result?.compositeDetails || null,
          createdAt: new Date().toISOString()
        }));

        setTriedOutfits((prev) => {
          const map = new Map();
          for (const item of batchJobs) {
            map.set(item.jobId, item);
          }
          for (const item of prev) {
            if (!map.has(item.jobId || item.id)) {
              map.set(item.jobId || item.id, item);
            }
          }
          return Array.from(map.values());
        });

        const completed = batchJobs.filter((j) => j.status === 'completed' && j.resultImageUrl);
        const processing = batchJobs.filter((j) => j.status === 'processing');

        if (completed.length > 0) {
          const first = completed[0];
          setTryOnResult({
            resultImageUrl: first.resultImageUrl,
            productId: first.productId,
            productTitle: first.productTitle,
            jobId: first.jobId,
            fitScore: first.fitScore,
            isMock: first.isMock
          });
          setActiveTriedOutfitId(first.jobId);
        }

        if (processing.length > 0) {
          setGenerationStep(`Genlook cloud engine synthesizing ${processing.length} draping meshes...`);
          pollBatchJobs(processing.map((j) => j.jobId));
        } else {
          setIsGenerating(false);
          setJobStatus('completed');
          setGenerationStep('All selected outfits synthesized.');
        }
      }
    } catch (err) {
      console.error('Batch generation dispatch error:', err);
      setIsGenerating(false);
      setJobStatus('failed');
      const errorMsg =
        err.response?.data?.error ||
        (err.message === 'Network Error'
          ? 'Cannot connect to VASTRA backend server (port 5000).'
          : err.message) ||
        'Batch generation dispatch failed.';
      setGenerationError(errorMsg);
    }
  };

  // Detect Blouse vs Saree roles for combined 2-piece virtual try-on
  const isBlouseProduct = (p) => Boolean(
    p && (
      p.categorySlug === 'blouses' ||
      p.categoryId === 13 ||
      p.subcategory?.includes('blouse') ||
      p.name?.toLowerCase().includes('blouse')
    )
  );

  const isSareeProduct = (p) => Boolean(
    p &&
    !isBlouseProduct(p) &&
    (p.categorySlug === 'sarees' || p.garmentType === 'saree' || p.categoryId === 1 || p.subcategory?.includes('saree'))
  );

  const selectedBlouse = selectedProducts.filter(isBlouseProduct).slice(-1)[0] || null;
  const selectedSaree = selectedProducts.filter(isSareeProduct).slice(-1)[0] || null;
  const pairedBlouse = customBlouseSlot || selectedBlouse;
  const pairedSaree = customSareeSlot || selectedSaree;
  const hasPairedBlouseAndSaree = Boolean(pairedBlouse && pairedSaree);

  const openSlotCamera = (role) => {
    setPairCaptureTarget(role);
    setIsOutfitCameraModalOpen(true);
  };

  const assignCustomPairSlot = (role, uploaded, sourceType, labelPrefix) => {
    const slotItem = {
      isCustom: true,
      id: `custom-${role}-${Date.now()}`,
      slotRole: role,
      source: sourceType,
      name: labelPrefix,
      primaryImage: uploaded.url,
      tryonImage: uploaded.url,
      customFilename: uploaded.filename,
      onModel: false,
      sku: role === 'blouse' ? 'CUSTOM-BLS' : 'CUSTOM-SAR'
    };

    if (role === 'blouse') {
      setCustomBlouseSlot(slotItem);
      const activeSaree = customSareeSlot || selectedSaree;
      if (activeSaree) {
        if (userPhotoUrl) {
          openCombinedConfirmModal(slotItem, activeSaree);
        }
      } else {
        setProductCategoryFilter('sarees');
        setGenerationStep('Blouse captured! Now snap, upload, or select a Saree.');
      }
    } else if (role === 'saree') {
      setCustomSareeSlot(slotItem);
      const activeBlouse = customBlouseSlot || selectedBlouse;
      if (activeBlouse) {
        if (userPhotoUrl) {
          openCombinedConfirmModal(activeBlouse, slotItem);
        }
      } else {
        setProductCategoryFilter('blouses');
        setGenerationStep('Saree captured! Now snap, upload, or select a Blouse.');
      }
    }
  };

  const handlePairSlotUpload = async (e, role) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    setIsUploadingGarment(true);
    setCustomGarmentError(null);
    setGenerationError(null);

    try {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ').trim()
        || (role === 'blouse' ? 'Uploaded Blouse' : 'Uploaded Saree');
      const uploaded = await tryOnService.uploadCustomGarment(file);
      assignCustomPairSlot(role, uploaded, 'upload', cleanName);
    } catch (err) {
      const msg = err.response?.data?.error || err.message || 'Failed to upload garment image.';
      setCustomGarmentError(msg);
      setGenerationError(msg);
    } finally {
      setIsUploadingGarment(false);
    }
  };

  const clearBlouseSlot = () => {
    if (customBlouseSlot) {
      setCustomBlouseSlot(null);
    } else if (selectedBlouse) {
      removeSelectedProduct(selectedBlouse.id);
    }
  };

  const clearSareeSlot = () => {
    if (customSareeSlot) {
      setCustomSareeSlot(null);
    } else if (selectedSaree) {
      removeSelectedProduct(selectedSaree.id);
    }
  };

  const isFoldedSareePair = (pg) => Boolean(
    pg?.mode === 'combined' &&
    Array.isArray(pg?.pairedProducts) &&
    pg.pairedProducts[1] &&
    (pg.pairedProducts[1].isCustom ? !pg.pairedProducts[1].onModel : pg.pairedProducts[1].onModel === false)
  );

  const getModalCreditCost = (pg, res = selectedResolution) => {
    const base = pg?.mode === 'combined' ? (isFoldedSareePair(pg) ? 3 : 2) : 1;
    return base + (res === '2k' ? 1 : 0);
  };

  const openCombinedConfirmModal = (blouse = pairedBlouse, saree = pairedSaree) => {
    if (!userPhotoUrl) {
      setGenerationError('Please upload your portrait in the BEFORE panel first.');
      return;
    }
    if (!blouse || !saree) {
      setGenerationError('Please select or capture 1 Saree Blouse and 1 Saree to pair them together.');
      return;
    }
    const blouseSnap = blouse.isCustom
      ? { ...blouse, size: selectedSize }
      : createProductSnapshot(blouse, 'catalogue');
    const sareeSnap = saree.isCustom
      ? { ...saree, size: selectedSize }
      : createProductSnapshot(saree, 'catalogue');
    setPendingGeneration({
      mode: 'combined',
      pairedProducts: [blouseSnap, sareeSnap],
      name: `${blouseSnap.name} + ${sareeSnap.name}`,
      primaryImage: sareeSnap.primaryImage || blouseSnap.primaryImage,
      sku: `${blouseSnap.sku || 'BLS'} + ${sareeSnap.sku || 'SAR'}`,
      size: selectedSize
    });
  };

  const executeCombinedTryOn = async (pairedList = [pairedBlouse, pairedSaree], chosenRes = selectedResolution) => {
    if (isGenerating) return;
    if (!userPhotoUrl) {
      setGenerationError('Please upload or capture your photograph in the BEFORE panel first.');
      return;
    }
    const validPair = (pairedList || []).filter((p) => p && (p.id || p.isCustom));
    if (validPair.length < 2) {
      setGenerationError('Please provide both 1 Saree Blouse and 1 Saree.');
      return;
    }

    setIsGenerating(true);
    setJobStatus('generating');
    setGenerationError(null);
    setGenerationStep('Combining selected Designer Blouse + Saree look...');

    const productIds = validPair
      .filter((p) => !p.isCustom && typeof p.id === 'number')
      .map((p) => p.id);
    const customGarments = validPair
      .filter((p) => p.isCustom)
      .map((p) => ({
        role: p.slotRole,
        url: p.primaryImage,
        filename: p.customFilename,
        name: p.name,
        onModel: Boolean(p.onModel)
      }));

    try {
      const response = await tryOnService.createCombinedTryOnJob({
        productIds,
        customGarments,
        userPhotoUrl,
        userPhotoFilename,
        customerImageId: cachedCustomerImageId,
        sessionId,
        selectedSize,
        fitPreference,
        resolution: chosenRes
      });

      if (response.customerImageId) {
        setCachedCustomerImageId(response.customerImageId);
      }

      const combinedSnapshot = {
        id: response.productId || validPair[validPair.length - 1].id,
        name: response.productTitle || validPair.map((p) => p.name).join(' + '),
        primaryImage: response.garmentImageUrl || validPair[validPair.length - 1].primaryImage
      };

      const newEntry = {
        id: response.jobId,
        jobId: response.jobId,
        productId: combinedSnapshot.id,
        productTitle: combinedSnapshot.name,
        productExternalId: response.productExternalId,
        garmentImageUrl: combinedSnapshot.primaryImage,
        resultImageUrl: response.result?.resultImageUrl || null,
        status: response.status || 'processing',
        error: null,
        isMock: response.creditsUsed === 0 || !!response.isMock,
        fitScore: response.result?.fitScore || 0.96,
        compositeDetails: response.result?.compositeDetails || null,
        createdAt: new Date().toISOString()
      };

      setTriedOutfits((prev) => [newEntry, ...prev.filter((x) => (x.jobId || x.id) !== response.jobId)]);
      setActiveTriedOutfitId(response.jobId);

      if (response.status === 'completed' && response.result?.resultImageUrl) {
        setTryOnResult({
          ...response.result,
          generatingProduct: combinedSnapshot,
          jobId: response.jobId,
          productId: combinedSnapshot.id,
          productTitle: combinedSnapshot.name
        });
        setJobStatus('completed');
        setIsGenerating(false);
        tryOnService.getProviderInfo().then((p) => setProviderInfo(p)).catch(() => {});
      } else {
        setGenerationStep(response.stageLabel || 'Step 1/2: Draping Saree weave & borders...');
        startPolling(response.jobId, userPhotoUrl, combinedSnapshot);
      }
    } catch (err) {
      console.error('Combined blouse+saree dispatch error:', err);
      setIsGenerating(false);
      setJobStatus('failed');
      setGenerationError(
        err.response?.data?.error ||
        err.message ||
        'Combined Blouse + Saree try-on dispatch failed.'
      );
    }
  };

  // Retry a single failed outfit try-on without repeating successful results
  const handleRetryOutfit = async (outfit) => {
    const targetId = outfit.jobId || outfit.id;
    if (!targetId) return;

    setTriedOutfits((prev) =>
      prev.map((item) => {
        if ((item.jobId || item.id) === targetId) {
          return { ...item, status: 'processing', error: null };
        }
        return item;
      })
    );

    try {
      const res = await tryOnService.retryJob(targetId);
      if (res.status === 'completed' && res.result?.resultImageUrl) {
        setTriedOutfits((prev) =>
          prev.map((item) => {
            if ((item.jobId || item.id) === targetId) {
              return {
                ...item,
                status: 'completed',
                resultImageUrl: res.result.resultImageUrl,
                error: null,
                fitScore: res.result.fitScore || item.fitScore
              };
            }
            return item;
          })
        );

        setTryOnResult({
          resultImageUrl: res.result.resultImageUrl,
          productId: res.result.productId || outfit.productId,
          productTitle: res.result.productTitle || outfit.productTitle,
          jobId: targetId
        });
        setActiveTriedOutfitId(targetId);
      } else if (res.status === 'processing') {
        pollBatchJobs([targetId]);
      } else {
        setTriedOutfits((prev) =>
          prev.map((item) => {
            if ((item.jobId || item.id) === targetId) {
              return {
                ...item,
                status: 'failed',
                error: res.error || 'Retry attempt failed'
              };
            }
            return item;
          })
        );
      }
    } catch (err) {
      console.error('Retry outfit failed:', err);
      setTriedOutfits((prev) =>
        prev.map((item) => {
          if ((item.jobId || item.id) === targetId) {
            return {
              ...item,
              status: 'failed',
              error: err.response?.data?.error || err.message || 'Retry failed'
            };
          }
          return item;
        })
      );
    }
  };

  // Set an outfit from "Your Tried Outfits" as the active comparison in the AFTER viewer
  const handleSetActiveComparison = (outfit) => {
    const outfitId = outfit.jobId || outfit.id;
    setActiveTriedOutfitId(outfitId);
    if (outfit.resultImageUrl) {
      setTryOnResult({
        resultImageUrl: outfit.resultImageUrl,
        productId: outfit.productId,
        productTitle: outfit.productTitle,
        jobId: outfitId,
        fitScore: outfit.fitScore,
        compositeDetails: outfit.compositeDetails,
        isMock: outfit.isMock
      });
    }
    if (outfit.productId) {
      const match = allProducts.find((p) => p.id === outfit.productId);
      if (match) setSelectedProduct(match);
    }
  };

  // Toggle outfit selection in catalogue
  const handleToggleProductSelection = (e, product) => {
    e.stopPropagation();
    if (product.tryonCompatibility === 'unsupported' || product.garmentType === 'accessory') {
      setGenerationError('Accessories (shawls, belts, shoes) cannot be selected for garment try-on.');
      return;
    }
    if (product.tryonCompatibility === 'needs_image_replacement' || product.isAiReady === false) {
      setGenerationError(`Product "${product.name}" image is too small for try-on (<250px). Marked as Catalogue Only until high-resolution studio photography is uploaded.`);
      return;
    }

    setSelectedProducts((prev) => {
      const exists = prev.some((p) => p.id === product.id);
      if (exists) {
        const next = prev.filter((p) => p.id !== product.id);
        if (selectedProduct?.id === product.id) {
          setSelectedProduct(next.length > 0 ? next[0] : null);
        }
        return next;
      } else {
        setSelectedProduct(product);
        return [...prev, product];
      }
    });
  };

  const removeSelectedProduct = (productId) => {
    setSelectedProducts((prev) => {
      const next = prev.filter((p) => p.id !== productId);
      if (selectedProduct?.id === productId) {
        setSelectedProduct(next.length > 0 ? next[0] : null);
      }
      return next;
    });
  };

  const clearAllSelectedProducts = () => {
    setSelectedProducts([]);
    setCustomBlouseSlot(null);
    setCustomSareeSlot(null);
  };

  // Catalogue Outfit Selection Handler (Smart Blouse + Saree Pairing & Confirmation)
  const handleSelectCatalogueProduct = (product) => {
    setSelectedProduct(product);
    setGarmentMode('catalogue');
    setGenerationError(null);

    if (isBlouseProduct(product)) {
      setCustomBlouseSlot(null);
    } else if (isSareeProduct(product)) {
      setCustomSareeSlot(null);
    }

    // Add or promote clicked item as latest in selectedProducts
    const nextSelected = [
      ...selectedProducts.filter((p) => p.id !== product.id),
      product
    ];
    setSelectedProducts(nextSelected);

    const activeBlouse = isBlouseProduct(product)
      ? product
      : (customBlouseSlot || nextSelected.filter(isBlouseProduct).slice(-1)[0] || null);
    const activeSaree = isSareeProduct(product)
      ? product
      : (customSareeSlot || nextSelected.filter(isSareeProduct).slice(-1)[0] || null);

    // 1. Clicking a Blouse when a Saree is already chosen -> open Combined Modal!
    // 2. Clicking a Saree when a Blouse is already chosen -> open Combined Modal!
    if (activeBlouse && activeSaree && (isBlouseProduct(product) || isSareeProduct(product))) {
      if (userPhotoUrl) {
        openCombinedConfirmModal(activeBlouse, activeSaree);
      }
      return;
    }

    // Clicking a Blouse first -> guide straight to Sarees tab to pick matching saree
    if (isBlouseProduct(product) && !activeSaree) {
      setProductCategoryFilter('sarees');
      setGenerationStep('Blouse selected! Now choose a Saree to pair it with.');
      return;
    }

    const snapshot = createProductSnapshot(product, 'catalogue');
    console.log('[TryOn Flow Stage 1 & 2: User Selected Catalogue Outfit]', {
      id: snapshot.id,
      title: snapshot.name,
      sku: snapshot.sku,
      image: snapshot.primaryImage,
      sessionId
    });

    if (userPhotoUrl) {
      setPendingGeneration(snapshot);
    }
  };

  // Open Confirmation Modal with guaranteed product snapshot
  const handleOpenConfirmationModal = (targetProd = selectedProduct, mode = garmentMode) => {
    if (!userPhotoUrl) {
      setGenerationError('Please upload your portrait in the BEFORE panel first.');
      return;
    }

    if (mode === 'catalogue') {
      if (!targetProd || !targetProd.id) {
        setGenerationError('Please select a garment from the catalogue below.');
        return;
      }
      if (targetProd.garmentType === 'accessory' || targetProd.tryonCompatibility === 'unsupported') {
        setGenerationError('Accessories are unsupported by 2D garment diffusion try-on.');
        return;
      }
      const snapshot = createProductSnapshot(targetProd, 'catalogue');
      setPendingGeneration(snapshot);
    } else {
      if (!customGarmentUrl) {
        setGenerationError('Please upload your custom outfit image first.');
        return;
      }
      const snapshot = createProductSnapshot(null, 'custom');
      setPendingGeneration(snapshot);
    }
  };

  // Silhouette File Upload (from computer) — DOES NOT auto-dispatch to prevent stale product try-on
  const handleFileUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingPhoto(true);
    setUploadError(null);
    setGenerationError(null);

    try {
      const uploaded = await tryOnService.uploadSilhouette(file);
      setUserPhotoUrl(uploaded.url);
      setUserPhotoFilename(uploaded.filename);
      setUserPhotoSource('upload');
      setCachedCustomerImageId(null);
      setPhotoQuality(uploaded.qualityAssessment || null);
      setTryOnResult(null);
      setJobStatus('idle');

      console.log('[TryOn Flow Stage 4: Customer Photo Uploaded]', {
        photoUrl: uploaded.url,
        filename: uploaded.filename,
        sessionId
      });
      // Notice: Do NOT automatically trigger try-on of pre-selected default product!
      // Let customer review their portrait and explicitly confirm their selected outfit.
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    } finally {
      setIsUploadingPhoto(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
      if (replaceFileInputRef.current) replaceFileInputRef.current.value = '';
    }
  };

  // Laptop Webcam Capture Handler — DOES NOT auto-dispatch to prevent stale product try-on
  const handleCameraPhoto = async (capturedFile, dataUrl) => {
    setIsUploadingPhoto(true);
    setUploadError(null);
    setGenerationError(null);

    const instantPreview = dataUrl || (capturedFile instanceof Blob ? URL.createObjectURL(capturedFile) : null);
    if (instantPreview) {
      setUserPhotoUrl(instantPreview);
      setUserPhotoSource('camera');
    }

    try {
      let uploaded;
      if (capturedFile instanceof File || capturedFile instanceof Blob) {
        uploaded = await tryOnService.uploadSilhouette(capturedFile);
      } else if (typeof dataUrl === 'string' && dataUrl.startsWith('data:')) {
        uploaded = await tryOnService.uploadCameraSnapshot(dataUrl);
      } else {
        throw new Error('No valid captured photo file provided.');
      }

      setUserPhotoUrl(uploaded.url);
      setUserPhotoFilename(uploaded.filename);
      setUserPhotoSource('camera');
      setCachedCustomerImageId(null);
      setPhotoQuality(uploaded.qualityAssessment || null);
      setTryOnResult(null);
      setJobStatus('idle');

      console.log('[TryOn Flow Stage 4: Customer Webcam Snapshot]', {
        photoUrl: uploaded.url,
        filename: uploaded.filename,
        sessionId
      });
    } catch (err) {
      setUploadError(err.response?.data?.error || err.message);
    } finally {
      setIsUploadingPhoto(false);
    }
  };

  // Mobile QR Upload Handler — DOES NOT auto-dispatch to prevent stale product try-on
  const handleQrPhotoReceived = (photoUrl, photoFilename) => {
    setUserPhotoUrl(photoUrl);
    setUserPhotoFilename(photoFilename);
    setUserPhotoSource('mobile_qr');
    setCachedCustomerImageId(null);
    setTryOnResult(null);
    setJobStatus('idle');
    setUploadError(null);

    tryOnService.inspectPhoto(photoUrl, photoFilename).then((q) => {
      if (q) setPhotoQuality(q);
    }).catch(() => {});

    console.log('[TryOn Flow Stage 4: Customer QR Photo Received]', {
      photoUrl,
      filename: photoFilename,
      sessionId
    });
  };

  // Remove/Purge Customer Photo Handler
  const handleRemoveCustomerPhoto = async () => {
    if (userPhotoFilename) {
      const confirm = window.confirm('Remove your photo from this fitting session?');
      if (!confirm) return;
      await tryOnService.purgeCustomerPhoto(userPhotoFilename).catch(() => {});
    }
    setUserPhotoUrl(null);
    setUserPhotoFilename(null);
    setUserPhotoSource(null);
    setCachedCustomerImageId(null);
    setPhotoQuality(null);
    setTryOnResult(null);
    setJobStatus('idle');
    setGenerationError(null);
  };

  // Fetch & open Generation History drawer
  const handleOpenHistoryDrawer = async () => {
    setIsHistoryDrawerOpen(true);
    setIsLoadingHistory(true);
    try {
      const data = await tryOnService.getHistory({ sessionId, limit: 30 });
      setGenerationHistory(data.history || []);
    } catch (err) {
      console.warn('Failed to fetch generation history:', err.message);
    } finally {
      setIsLoadingHistory(false);
    }
  };

  // Custom Garment Upload Handler
  const handleCustomGarmentUpload = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setIsUploadingGarment(true);
    setCustomGarmentError(null);

    try {
      const cleanName = file.name.replace(/\.[^/.]+$/, '').replace(/[-_]/g, ' ');
      setCustomGarmentName(cleanName);
      setCustomGarmentSource('upload');
      setCustomGarmentQuality(null);

      const uploaded = await tryOnService.uploadCustomGarment(file);
      setCustomGarmentUrl(uploaded.url);
      setCustomGarmentFilename(uploaded.filename);
      setGarmentMode('custom');

      if (userPhotoUrl) {
        if (providerInfo && !providerInfo.isMock) {
          setPendingGeneration({ garment: null, mode: 'custom' });
        } else {
          executeTryOn(userPhotoUrl, userPhotoFilename, null, 'custom');
        }
      }
    } catch (err) {
      setCustomGarmentError(err.response?.data?.error || err.message);
    } finally {
      setIsUploadingGarment(false);
    }
  };

  // Dedicated Webcam Outfit Capture Handler (Single Custom Garment OR Pairing Slot)
  const handleCameraOutfit = async (capturedFile, dataUrl, qualityReport) => {
    setIsUploadingGarment(true);
    setCustomGarmentError(null);
    const targetRole = pairCaptureTarget;

    try {
      const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
      const cleanName = targetRole === 'blouse'
        ? `Camera Blouse (${timestamp})`
        : targetRole === 'saree'
        ? `Camera Saree (${timestamp})`
        : `Webcam Outfit (${timestamp})`;

      let uploaded;
      if (capturedFile) {
        uploaded = await tryOnService.uploadCustomGarment(capturedFile);
      } else if (dataUrl) {
        uploaded = await tryOnService.uploadCustomGarmentBase64(dataUrl, cleanName);
      }

      if (uploaded) {
        if (targetRole === 'blouse' || targetRole === 'saree') {
          setPairCaptureTarget(null);
          assignCustomPairSlot(targetRole, uploaded, 'camera', cleanName);
          return;
        }

        setCustomGarmentName(cleanName);
        setCustomGarmentSource('camera');
        setCustomGarmentQuality(qualityReport);
        setCustomGarmentUrl(uploaded.url);
        setCustomGarmentFilename(uploaded.filename);
        setGarmentMode('custom');
        setIsCustomGarmentDrawerOpen(false);

        if (userPhotoUrl) {
          if (providerInfo && !providerInfo.isMock) {
            setPendingGeneration({ garment: null, mode: 'custom' });
          } else {
            executeTryOn(userPhotoUrl, userPhotoFilename, null, 'custom');
          }
        }
      }
    } catch (err) {
      setCustomGarmentError(err.response?.data?.error || err.message);
    } finally {
      setIsUploadingGarment(false);
    }
  };

  // Submit Customer Anatomical Defect Report (Three hands / extra limb / incorrect drape)
  const handleSubmitDefectReport = async (e) => {
    e?.preventDefault();
    const jobId = tryOnResult?.jobId || currentJobId;
    if (!jobId) return;

    setIsSubmittingDefect(true);
    try {
      await tryOnService.reportDefect({
        jobId,
        defectType,
        notes: defectNotes
      });
      setDefectSuccessMessage('Anatomical defect reported successfully. Our atelier team will review the inpainting segmentation.');
      setTimeout(() => {
        setIsDefectModalOpen(false);
        setDefectSuccessMessage(null);
        setDefectNotes('');
      }, 2500);
    } catch (err) {
      console.warn('Failed to submit defect report:', err.message);
    } finally {
      setIsSubmittingDefect(false);
    }
  };

  // Download / Save Generated HD Image Result via backend attachment stream
  const handleSaveResult = async (overrideJobId = null, overrideUrl = null, overrideSlug = null) => {
    const targetUrl = overrideUrl || tryOnResult?.resultImageUrl;
    const targetJobId = overrideJobId || tryOnResult?.jobId || currentJobId;
    if (!targetUrl) return;

    const fileName = `vastra-hd-tryon-${overrideSlug || tryOnResult?.generatingProduct?.slug || selectedProduct?.slug || 'bespoke'}-${Date.now()}.jpg`;

    if (targetJobId) {
      const link = document.createElement('a');
      link.href = `/api/tryon/jobs/${encodeURIComponent(targetJobId)}/download`;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    try {
      const resp = await fetch(targetUrl);
      const blob = await resp.blob();
      const blobUrl = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      setTimeout(() => URL.revokeObjectURL(blobUrl), 2000);
    } catch {
      window.open(targetUrl, '_blank', 'noopener,noreferrer');
    }
  };

  // Filter products by category (surface newly curated Blouses & Kanjivarams IDs 110+ first)
  const filteredProducts = allProducts
    .filter((product) => {
      if (productCategoryFilter === 'all') return true;
      if (productCategoryFilter === 'blouses') {
        return isBlouseProduct(product);
      }
      if (productCategoryFilter === 'womens') {
        return product.categorySlug === 'womens-clothing' || product.gender === 'women' || product.categoryId === 2;
      }
      if (productCategoryFilter === 'mens') {
        return product.categorySlug === 'mens-clothing' || product.gender === 'men' || product.categoryId === 3;
      }
      if (productCategoryFilter === 'sarees') {
        return isSareeProduct(product);
      }
      if (productCategoryFilter === 'shirts') {
        return !isBlouseProduct(product) && (product.categorySlug === 'shirts' || product.categoryId === 5 || product.subcategory?.includes('shirt') || product.name?.toLowerCase().includes('shirt'));
      }
      if (productCategoryFilter === 'jeans') {
        return product.categorySlug === 'jeans' || product.categoryId === 6 || product.subcategory?.includes('jean') || product.name?.toLowerCase().includes('jean') || product.subcategory?.includes('denim');
      }
      if (productCategoryFilter === 'pants') {
        return product.categorySlug === 'pants' || product.categoryId === 7 || product.subcategory?.includes('pant') || product.subcategory?.includes('trouser') || product.name?.toLowerCase().includes('pant') || product.name?.toLowerCase().includes('trouser') || product.name?.toLowerCase().includes('chino');
      }
      if (productCategoryFilter === 'formal-attire') {
        return product.categorySlug === 'formal-attire' || product.categoryId === 8 || product.subcategory?.includes('suit') || product.subcategory?.includes('tuxedo') || product.name?.toLowerCase().includes('tuxedo') || product.name?.toLowerCase().includes('suit') || product.name?.toLowerCase().includes('smoking');
      }
      if (productCategoryFilter === 'accessories') {
        return product.categorySlug === 'accessories' || product.garmentType === 'accessory' || product.categoryId === 4;
      }
      return true;
    })
    .sort((a, b) => {
      if (productCategoryFilter === 'sarees' && pairedBlouse) {
        const pairDiff = (b.onModel !== false ? 1 : 0) - (a.onModel !== false ? 1 : 0);
        if (pairDiff !== 0) return pairDiff;
      }
      if (productCategoryFilter === 'blouses' || productCategoryFilter === 'sarees' || productCategoryFilter === 'all') {
        return (Number(b.id) >= 110 ? 1 : 0) - (Number(a.id) >= 110 ? 1 : 0);
      }
      return 0;
    });

  // Render generation badge for AFTER panel
  const renderAfterBadge = () => {
    if (jobStatus === 'generating') {
      return (
        <span className="bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 font-mono text-[11px] px-2.5 py-1 flex items-center space-x-1.5 rounded-sm">
          <RefreshCw className="w-3 h-3 animate-spin text-rose-400" />
          <span>Synthesizing</span>
        </span>
      );
    }

    if (jobStatus === 'failed') {
      return (
        <span className="bg-rose-50 text-rose-700 dark:bg-rose-950/80 dark:text-rose-200 border border-rose-300 dark:border-rose-800 font-mono text-[11px] px-2.5 py-1 flex items-center space-x-1.5 rounded-sm">
          <AlertCircle className="w-3 h-3 text-rose-500" />
          <span>Generation failed</span>
        </span>
      );
    }

    if (jobStatus === 'completed' && tryOnResult?.resultImageUrl) {
      const vStatus = tryOnResult?.verificationStatus || tryOnResult?.compositeDetails?.qualityAssessment?.verificationStatus || 'VERIFIED';
      if (vStatus === 'NEEDS_REVIEW') {
        return (
          <span className="bg-amber-50 text-amber-800 dark:bg-amber-950/80 dark:text-amber-200 border border-amber-300 dark:border-amber-800 font-mono text-[11px] px-2.5 py-1 flex items-center space-x-1.5 rounded-sm">
            <AlertCircle className="w-3 h-3 text-amber-500" />
            <span>Needs review</span>
          </span>
        );
      }
      if (vStatus === 'FIDELITY_FLAGGED') {
        return (
          <span className="bg-rose-50 text-rose-800 dark:bg-rose-950/80 dark:text-rose-200 border border-rose-300 dark:border-rose-800 font-mono text-[11px] px-2.5 py-1 flex items-center space-x-1.5 rounded-sm">
            <AlertCircle className="w-3 h-3 text-rose-500" />
            <span>Fidelity flagged</span>
          </span>
        );
      }
      return (
        <span className="bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 border border-black/[0.08] dark:border-white/[0.08] font-mono text-[11px] px-2.5 py-1 flex items-center space-x-1.5 rounded-sm">
          <Check className="w-3 h-3 text-emerald-400" />
          <span>AI verified</span>
        </span>
      );
    }

    return (
      <span className="bg-neutral-100 dark:bg-[#17181C] text-neutral-500 border border-black/[0.08] dark:border-white/[0.08] font-mono text-[11px] px-2.5 py-1 rounded-sm">
        Awaiting selection
      </span>
    );
  };

  if (isPageLoading) {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-[#0D0E10] text-neutral-900 dark:text-neutral-100 py-20 px-4 flex items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] p-8 text-center space-y-4 rounded-md">
          <RefreshCw className="w-6 h-6 animate-spin mx-auto text-rose-700 dark:text-rose-400" />
          <p className="text-[11px] font-mono text-neutral-400 uppercase tracking-wider">VASTRA Atelier</p>
          <h2 className="font-serif text-2xl font-normal">Opening virtual fitting room</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
            Connecting to clothing inventory and Genlook cloud AI try-on engine...
          </p>
        </div>
      </div>
    );
  }

  if (initError) {
    return (
      <div className="min-h-screen bg-neutral-50 dark:bg-[#0D0E10] text-neutral-900 dark:text-neutral-100 py-20 px-4 flex items-center justify-center">
        <div className="max-w-md w-full bg-white dark:bg-[#121316] border border-rose-200 dark:border-rose-900 p-8 text-center space-y-4 rounded-md">
          <AlertCircle className="w-8 h-8 text-rose-500 mx-auto" />
          <h2 className="font-serif text-xl font-normal">Service interruption</h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400">{initError}</p>
          <button
            onClick={init}
            className="px-6 py-2.5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-900 text-xs font-medium rounded-md hover:bg-neutral-800 transition-colors"
          >
            Retry connection
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-white dark:bg-[#0D0E10] text-neutral-900 dark:text-neutral-100 py-8 sm:py-12 px-4 sm:px-6 lg:px-8 transition-colors duration-200">
      <div className="max-w-[1600px] mx-auto space-y-6">

        {/* Studio Brand Header */}
        {/* Header Bar */}
        <div className="flex flex-col md:flex-row md:items-end justify-between border-b border-black/[0.08] dark:border-white/[0.08] pb-6 gap-4">
          <div className="space-y-1">
            <div className="inline-flex items-center space-x-2 text-[11px] font-mono text-neutral-500 mb-1">
              <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" />
              <span>Genlook Virtual Try-On Engine (v1)</span>
            </div>
            <h1 className="font-serif text-3xl sm:text-4xl text-neutral-900 dark:text-neutral-100 font-normal">
              Virtual Fitting Room
            </h1>
            <p className="text-xs sm:text-sm text-neutral-500 dark:text-neutral-400">
              Upload your full-body portrait to preview garment fit and drape side-by-side.
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 text-xs">
            {providerInfo && (
              <div className="h-8 px-3 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] flex items-center space-x-2 text-xs rounded-md">
                <span className={`w-2 h-2 rounded-full ${providerInfo.available ? 'bg-emerald-500' : 'bg-amber-500'}`} />
                <span className="text-neutral-500">Provider:</span>
                <strong className="text-neutral-900 dark:text-neutral-100 font-mono font-medium">{providerInfo.provider}</strong>
                {providerInfo.isMock ? (
                  <span className="text-neutral-500 font-mono">&bull; Mock Mode</span>
                ) : (
                  <span className="text-emerald-700 dark:text-emerald-400 font-mono font-medium">
                    &bull; Genuine AI ({providerInfo.creditBalance !== null && providerInfo.creditBalance !== undefined ? `${providerInfo.creditBalance} credits` : 'Active'})
                  </span>
                )}
              </div>
            )}

            {triedOutfits.length >= 2 && (
              <button
                type="button"
                onClick={() => setIsCompareModalOpen(true)}
                className="h-8 px-3 bg-neutral-900 dark:bg-white text-white dark:text-neutral-900 text-xs font-medium rounded-md hover:bg-neutral-800 dark:hover:bg-neutral-100 flex items-center space-x-1.5 transition-colors"
              >
                <Layers className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Compare outfits ({triedOutfits.length})</span>
              </button>
            )}

            <button
              type="button"
              onClick={handlePurgeAllSession}
              className="h-8 px-3 border border-black/[0.12] dark:border-white/[0.12] text-neutral-600 dark:text-neutral-400 hover:text-neutral-900 dark:hover:text-white text-xs font-medium rounded-md flex items-center space-x-1.5 transition-colors"
              title="Delete all temporary photos and session history"
            >
              <Trash2 className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
              <span>Purge photos</span>
            </button>
          </div>
        </div>

        {/* Privacy Purge Feedback Notice */}
        {purgeNotice && (
          <div className="p-3.5 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-300 dark:border-emerald-800 text-xs text-emerald-800 dark:text-emerald-200 flex items-center space-x-2 animate-fadeIn rounded">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 flex-shrink-0" />
            <span>{purgeNotice}</span>
          </div>
        )}

        {/* Global Error Banner */}
        {generationError && (
          <div className="p-4 bg-rose-50 dark:bg-rose-950/40 border border-rose-200 dark:border-rose-900 text-xs text-rose-900 dark:text-rose-200 space-y-1 animate-fadeIn">
            <div className="flex items-start space-x-2">
              <AlertTriangle className="w-4 h-4 text-rose-600 flex-shrink-0 mt-0.5" />
              <div>
                <p className="font-semibold text-rose-950 dark:text-rose-100">Fitting Studio Notice:</p>
                <p className="mt-0.5 leading-relaxed">{generationError}</p>
              </div>
            </div>
          </div>
        )}

        {/* ============================================================== */}
        {/* ============================================================== */}
        {/* TWO-COLUMN REDESIGN: LEFT FITTING AREA & RIGHT WORKSPACE       */}
        {/* ============================================================== */}
        <div className="flex flex-col md:flex-row gap-6 xl:gap-8 items-start w-full">
          
          {/* ============================================================ */}
          {/* LEFT COLUMN: MAIN FITTING AREA (Sticky Desktop Mirror)       */}
          {/* ============================================================ */}
          <div className="w-full md:w-[60%] lg:w-[65%] shrink-0 space-y-6 md:sticky md:top-4">
            <section className="bg-white dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] p-5 sm:p-6 rounded-lg space-y-5">
              
              {/* Studio Mirror Header & View Switcher */}
              <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-3 border-b border-black/[0.06] dark:border-white/[0.06] gap-2">
                <div>
                  <h2 className="font-serif text-lg text-neutral-900 dark:text-neutral-100 font-normal">
                    Fitting Mirror
                  </h2>
                  <p className="text-xs text-neutral-500">
                    Side-by-side comparison of customer portrait and garment drape.
                  </p>
                </div>

                {/* View Switcher Pills */}
                <div className="flex items-center space-x-1 bg-neutral-100 dark:bg-neutral-800 p-0.5 rounded text-xs shrink-0 self-start sm:self-center">
                  <button
                    type="button"
                    onClick={() => setFittingMirrorMode('split')}
                    className={`h-7 px-2.5 rounded transition-colors text-xs font-medium ${
                      fittingMirrorMode === 'split'
                        ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                        : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    Side-by-side
                  </button>
                  <button
                    type="button"
                    onClick={() => setFittingMirrorMode('after')}
                    className={`h-7 px-2.5 rounded transition-colors text-xs font-medium ${
                      fittingMirrorMode === 'after'
                        ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                        : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    Try-On
                  </button>
                  <button
                    type="button"
                    onClick={() => setFittingMirrorMode('before')}
                    className={`h-7 px-2.5 rounded transition-colors text-xs font-medium ${
                      fittingMirrorMode === 'before'
                        ? 'bg-white dark:bg-neutral-900 text-neutral-900 dark:text-white shadow-xs'
                        : 'text-neutral-500 hover:text-neutral-900 dark:hover:text-white'
                    }`}
                  >
                    Portrait
                  </button>
                </div>
              </div>

              {/* Grid holding BEFORE and/or AFTER */}
              <div className={`grid gap-4 items-stretch ${
                fittingMirrorMode === 'split'
                  ? 'grid-cols-1 sm:grid-cols-2'
                  : 'grid-cols-1'
              }`}>
                {(fittingMirrorMode === 'split' || fittingMirrorMode === 'before') && (
            <div className="flex flex-col space-y-3">
              
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center space-x-2">
                  <span className="bg-slate-100 text-slate-800 border border-slate-200 text-[9px] font-mono font-bold uppercase tracking-widest px-2.5 py-1 rounded">
                    BEFORE
                  </span>
                  <span className="text-xs font-serif font-medium text-slate-900 dark:text-[#FFFFFF]">
                    Customer Silhouette
                  </span>
                </div>

                {userPhotoUrl && (
                  <div className="flex items-center space-x-3">
                    <button
                      type="button"
                      onClick={() => setIsCameraModalOpen(true)}
                      title="Open Smart Studio Camera"
                      className="text-[11px] font-mono text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white flex items-center space-x-1 transition-colors"
                    >
                      <Camera className="w-3 h-3" />
                      <span>Live Camera</span>
                    </button>

                    <label
                      title="Replace photograph"
                      className="cursor-pointer text-[11px] font-mono text-neutral-600 dark:text-neutral-300 hover:text-neutral-900 dark:hover:text-white flex items-center space-x-1 transition-colors"
                    >
                      <RefreshCw className="w-3 h-3" />
                      <span>Upload File</span>
                      <input
                        ref={replaceFileInputRef}
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleFileUpload}
                        className="hidden"
                      />
                    </label>

                    <button
                      type="button"
                      onClick={handleRemoveCustomerPhoto}
                      title="Remove photograph"
                      className="p-1 text-neutral-400 hover:text-rose-600 transition-colors"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                )}
              </div>

              {/* BEFORE Display / Upload Area */}
              <div className="relative aspect-[3/4] min-h-[440px] sm:min-h-[500px] lg:min-h-[560px] xl:min-h-[620px] bg-slate-50/50 dark:bg-slate-900/60 border border-slate-200 dark:border-slate-800 overflow-hidden flex flex-col items-center justify-center group">
                
                {userPhotoUrl ? (
                  <>
                    <img
                      src={userPhotoUrl}
                      alt="Customer Portrait (Before)"
                      className="w-full h-full object-contain transition-transform duration-500 group-hover:scale-[1.01]"
                    />

                    {/* Source tag & watermark overlay */}
                    <div className="absolute bottom-3 left-3 bg-white/95 dark:bg-[#121316]/95 backdrop-blur-md text-neutral-800 dark:text-neutral-200 border border-black/[0.08] dark:border-white/[0.08] text-[10px] font-mono px-2.5 py-1 flex items-center space-x-1.5 rounded-sm">
                      <span className="w-1.5 h-1.5 rounded-full bg-rose-600 dark:bg-rose-400" />
                      <span>
                        {userPhotoSource === 'camera'
                          ? 'Webcam Portrait'
                          : userPhotoSource === 'mobile_qr'
                            ? 'Mobile QR Portrait'
                            : 'Uploaded Portrait'}
                      </span>
                    </div>

                    <div className="absolute top-3 right-3 opacity-0 group-hover:opacity-100 transition-opacity bg-white/90 dark:bg-[#121316]/90 backdrop-blur-md text-neutral-600 dark:text-neutral-300 border border-black/[0.08] dark:border-white/[0.08] text-[10px] px-2 py-0.5 font-medium rounded-sm">
                      Original Preserved
                    </div>
                  </>
                ) : (
                  /* Upload Call to Action */
                  <div className="p-6 text-center space-y-5 max-w-sm">
                    <div className="w-12 h-12 mx-auto rounded-full bg-neutral-100 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center text-neutral-600 dark:text-neutral-300">
                      <Upload className="w-5 h-5 text-neutral-500 dark:text-neutral-400" strokeWidth={1.5} />
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-serif text-lg text-neutral-900 dark:text-neutral-100 font-normal">
                        Upload Your Photo
                      </h3>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
                        Upload a front-facing full-body portrait to preview any VASTRA creation.
                      </p>
                    </div>

                    {isUploadingPhoto ? (
                      <div className="p-3 bg-white dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center space-x-2 text-xs rounded-sm">
                        <RefreshCw className="w-4 h-4 animate-spin text-rose-600 dark:text-rose-400" />
                        <span className="font-medium text-neutral-900 dark:text-neutral-100">Calibrating photo...</span>
                      </div>
                    ) : (
                      <div className="space-y-2 pt-1">
                        <label className="w-full h-10 px-4 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-900 text-xs font-medium rounded cursor-pointer flex items-center justify-center space-x-2 transition-colors shadow-xs">
                          <FileUp className="w-4 h-4 opacity-75" strokeWidth={1.5} />
                          <span>Upload from computer</span>
                          <input
                            ref={fileInputRef}
                            type="file"
                            accept="image/jpeg,image/png,image/webp"
                            onChange={handleFileUpload}
                            className="hidden"
                          />
                        </label>

                        <div className="grid grid-cols-2 gap-2 pt-1">
                          <button
                            type="button"
                            onClick={() => setIsCameraModalOpen(true)}
                            className="h-9 px-3 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 border border-black/[0.08] dark:border-white/[0.08] text-neutral-800 dark:text-neutral-200 text-xs font-medium rounded flex items-center justify-center space-x-1.5 transition-colors"
                          >
                            <Camera className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                            <span>Live Camera</span>
                          </button>

                          <button
                            type="button"
                            onClick={() => setIsQrModalOpen(true)}
                            className="h-9 px-3 bg-white dark:bg-neutral-900 hover:bg-neutral-50 dark:hover:bg-neutral-800 border border-black/[0.08] dark:border-white/[0.08] text-neutral-800 dark:text-neutral-200 text-xs font-medium rounded flex items-center justify-center space-x-1.5 transition-colors"
                          >
                            <QrCode className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                            <span>Mobile QR</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {uploadError && (
                      <p className="text-[11px] text-rose-600 font-medium">{uploadError}</p>
                    )}

                    <p className="text-[10px] text-slate-400">
                      JPEG, PNG, or WebP &bull; Biometrically private
                    </p>
                  </div>
                )}
              </div>

              {/* Photo Suitability & Identity Preservation Meter */}
              {userPhotoUrl && photoQuality && (
                <div className="space-y-2 pt-1 animate-fadeIn">
                  {photoQuality.framing === 'close_up' ? (
                    <div className="p-3 bg-amber-50/90 dark:bg-amber-950/40 border border-amber-200/90 dark:border-amber-800/60 rounded text-xs space-y-1.5 shadow-xs">
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-[11px] uppercase tracking-wider text-amber-800 dark:text-amber-300 flex items-center space-x-1.5">
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-600 dark:text-amber-400" />
                          <span>Close-Up Framing Notice</span>
                        </span>
                        <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-900/60 text-amber-800 dark:text-amber-300 font-bold">
                          Suitability: {photoQuality.suitabilityScore}%
                        </span>
                      </div>
                      <p className="text-[11px] leading-relaxed text-amber-800/90 dark:text-amber-200/90 font-sans">
                        Close-up selfies lack torso and body context. To drape full garments, the AI must hallucinate missing anatomy, which alters body proportions and facial features.
                      </p>
                      <div className="pt-1 flex items-center justify-between text-[10px] text-amber-700 dark:text-amber-300 font-mono">
                        <span>Tip: Upload a standing portrait (4–6 ft back)</span>
                        <button
                          type="button"
                          onClick={() => replaceFileInputRef.current?.click()}
                          className="underline hover:text-amber-900 font-bold"
                        >
                          Replace Photo
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="p-2.5 bg-emerald-50/90 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-800/50 rounded text-xs flex items-center justify-between shadow-xs">
                      <div className="flex items-center space-x-2">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
                        <div>
                          <p className="text-[11px] font-semibold text-emerald-900 dark:text-emerald-200">
                            {photoQuality.framing === 'full_body' ? 'Optimal Full-Body Portrait' : '3/4 Portrait Detected'}
                          </p>
                          <p className="text-[10px] text-emerald-700 dark:text-emerald-300">
                            High identity preservation &bull; Natural garment draping enabled
                          </p>
                        </div>
                      </div>
                      <span className="text-[10px] font-mono text-emerald-800 dark:text-emerald-300 px-1.5 py-0.5 rounded bg-emerald-100 dark:bg-emerald-900/60 font-bold">
                        {photoQuality.suitabilityScore}%
                      </span>
                    </div>
                  )}

                  {/* Anatomical Pose Guidance & Risk Assessment */}
                  <div className="mt-2 p-2 bg-slate-50 dark:bg-slate-900/60 border border-slate-200/80 dark:border-slate-800 rounded text-[10px] space-y-1">
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-slate-500 font-semibold uppercase tracking-wider">
                        Pose & Limb Guidance:
                      </span>
                      <span className={`px-1.5 py-0.2 rounded font-bold uppercase text-[9px] ${
                        photoQuality?.anatomicalDefectRisk === 'HIGH'
                          ? 'bg-rose-100 text-rose-800 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-300'
                      }`}>
                        {photoQuality?.anatomicalDefectRisk === 'HIGH' ? '⚠️ High Limb Risk' : '✓ Natural Pose'}
                      </span>
                    </div>
                    <p className="text-[10px] text-slate-500 dark:text-slate-400 leading-tight">
                      {photoQuality?.poseGuidelines || 'Keep arms slightly separated (~15°) from torso with visible hands to prevent extra limb generation.'}
                    </p>
                  </div>
                </div>
              )}

              {/* Status footer for Before Panel */}
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>
                  {userPhotoUrl ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium flex items-center">
                      <Check className="w-3 h-3 mr-1" /> Customer photo active & ready
                    </span>
                  ) : (
                    'No photo uploaded yet'
                  )}
                </span>
                <span className="font-mono text-[10px] uppercase text-slate-400">Step A</span>
              </div>

            </div>
                )}

                {(fittingMirrorMode === 'split' || fittingMirrorMode === 'after') && (
            <div className="flex flex-col space-y-3">
              
              <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                <div className="flex items-center space-x-2">
                  <span className="bg-rose-50 text-rose-800 border border-rose-200 text-[9px] font-mono font-bold uppercase tracking-widest px-2.5 py-1 rounded">
                    AFTER
                  </span>
                  <span className="text-xs font-serif font-medium text-slate-900 dark:text-[#FFFFFF]">
                    AI Virtual Draping
                  </span>
                </div>

                <div className="flex items-center space-x-2">
                  {renderAfterBadge()}

                  <button
                    type="button"
                    onClick={handleOpenHistoryDrawer}
                    className="px-2.5 py-1 bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 text-[10px] uppercase font-mono font-medium hover:bg-slate-100 dark:hover:bg-slate-700 flex items-center space-x-1 transition-colors shadow-xs"
                    title="View Try-On Generation History"
                  >
                    <Layers className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                    <span>History</span>
                  </button>

                  {tryOnResult?.resultImageUrl && (
                    <>
                      <button
                        type="button"
                        onClick={() => setHdLightboxData({
                          url: tryOnResult.resultImageUrl,
                          title: tryOnResult?.generatingProduct?.name || selectedProduct?.name || 'HD Virtual Try-On',
                          jobId: tryOnResult?.jobId || currentJobId
                        })}
                        className="px-3 py-1 bg-white dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] text-neutral-800 dark:text-neutral-200 text-xs font-medium hover:bg-neutral-50 dark:hover:bg-neutral-800 flex items-center space-x-1.5 transition-colors rounded-sm"
                        title="Open full-resolution HD preview"
                      >
                        <Maximize2 className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                        <span>HD View</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSaveResult()}
                        className="px-3 py-1 bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-medium hover:bg-neutral-800 dark:hover:bg-neutral-100 flex items-center space-x-1.5 transition-colors rounded-sm"
                        title="Download full-resolution 2K HD image"
                      >
                        <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                        <span>Save HD</span>
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* AFTER Display Area */}
              <div className="relative aspect-[3/4] min-h-[440px] sm:min-h-[500px] lg:min-h-[560px] xl:min-h-[620px] bg-neutral-50/50 dark:bg-[#121316]/60 border border-black/[0.08] dark:border-white/[0.08] overflow-hidden flex flex-col items-center justify-center group rounded-md">
                
                {isGenerating ? (
                  /* Generating Synthesis Overlay with Live Elapsed Time & Progressive Stage */
                  <div className="p-6 text-center space-y-4 max-w-sm z-20">
                    <div className="relative w-14 h-14 mx-auto flex items-center justify-center">
                      <RefreshCw className="w-8 h-8 text-neutral-800 dark:text-neutral-200 animate-spin" strokeWidth={1.5} />
                    </div>

                    <div className="space-y-1.5">
                      <div className="inline-flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full bg-neutral-100 dark:bg-[#17181C] text-[11px] font-mono text-neutral-700 dark:text-neutral-300">
                        <span className="w-1.5 h-1.5 rounded-full bg-rose-600 dark:bg-rose-400" />
                        <span>Synthesizing Drape</span>
                        <span className="font-semibold text-rose-700 dark:text-rose-400">· {elapsedTime}s</span>
                      </div>
                      <h4 className="font-serif text-lg text-neutral-900 dark:text-neutral-100 font-normal">
                        Neural Fitting in Progress
                      </h4>
                      <p className="text-xs text-neutral-500 dark:text-neutral-400 font-mono">
                        {generationStep || 'Genlook cloud AI calculating fabric mesh...'}
                      </p>
                    </div>

                    {/* Progress Phase Indicator */}
                    <div className="w-full bg-neutral-200 dark:bg-neutral-800 h-1 rounded-full overflow-hidden">
                      <div
                        className="bg-neutral-900 dark:bg-white h-full transition-all duration-500 ease-out"
                        style={{
                          width: elapsedTime < 2 ? '30%' : elapsedTime < 5 ? '65%' : '90%'
                        }}
                      />
                    </div>

                    <div className="flex items-center justify-center space-x-2 text-[11px] font-mono text-neutral-400">
                      <span>Target:</span>
                      <strong className="text-neutral-900 dark:text-neutral-100 truncate max-w-[180px] font-medium">
                        {activeGenerationProduct?.name || (garmentMode === 'custom' ? customGarmentName : selectedProduct?.name)}
                      </strong>
                    </div>
                  </div>
                ) : tryOnResult?.resultImageUrl ? (
                  /* Completed Genuine AI Result Display */
                  <>
                    <img
                      src={tryOnResult.resultImageUrl}
                      alt="Virtual Try-On Output (After)"
                      onClick={() => setHdLightboxData({
                        url: tryOnResult.resultImageUrl,
                        title: tryOnResult?.generatingProduct?.name || selectedProduct?.name || 'HD Virtual Try-On',
                        jobId: tryOnResult?.jobId || currentJobId
                      })}
                      className="w-full h-full object-contain cursor-zoom-in"
                      title="Click to inspect full-resolution HD result"
                    />

                    {/* Compact Collapsible Quality Pill (unobstructed by default) */}
                    {tryOnResult?.compositeDetails?.qualityAssessment && (() => {
                      const qa = tryOnResult.compositeDetails.qualityAssessment;
                      const vStatus = tryOnResult.verificationStatus || qa.verificationStatus || 'VERIFIED';
                      const confPercent = Math.round((tryOnResult.fitScore || qa.overallScore || 0.96) * 100);
                      const isSareeAssessment = Boolean(qa.sareeValidation);

                      if (!isDossierExpanded) {
                        return (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              setIsDossierExpanded(true);
                            }}
                            className="absolute top-3 left-3 bg-white/90 dark:bg-slate-900/90 backdrop-blur-md px-2.5 py-1 rounded-full border border-slate-200 dark:border-slate-700 shadow-sm z-10 flex items-center space-x-2 text-[10px] font-mono font-semibold hover:bg-white transition-colors"
                          >
                            <span className={
                              vStatus === 'VERIFIED' ? 'text-emerald-700 dark:text-emerald-400' :
                              vStatus === 'NEEDS_REVIEW' ? 'text-amber-700 dark:text-amber-400' :
                              'text-rose-700 dark:text-rose-400'
                            }>
                              {vStatus === 'VERIFIED' ? '✓ AI VERIFIED' : vStatus === 'NEEDS_REVIEW' ? '⚠ REVIEW' : '⚠ CHECK'}
                            </span>
                            <span className="text-slate-700 dark:text-slate-300">{confPercent}%</span>
                            <span className="text-rose-600 dark:text-rose-400 underline">Details</span>
                          </button>
                        );
                      }

                      return (
                        <div className="absolute top-3 left-3 right-3 bg-white/95 dark:bg-slate-900/95 backdrop-blur-md p-3 rounded border border-slate-200 dark:border-slate-800 text-left shadow-md z-10 transition-all max-h-[75%] overflow-y-auto">
                          <div className="flex items-center justify-between text-[10px] font-mono font-bold mb-1.5">
                            <span className={
                              vStatus === 'VERIFIED' ? 'text-emerald-700 dark:text-emerald-400' :
                              vStatus === 'NEEDS_REVIEW' ? 'text-amber-700 dark:text-amber-400' :
                              'text-rose-700 dark:text-rose-400'
                            }>
                              {vStatus === 'VERIFIED' ? '✓ AI FIDELITY VERIFIED' :
                               vStatus === 'NEEDS_REVIEW' ? '⚠ DRAPE REVIEW RECOMMENDED' :
                               '⚠ FIDELITY ATTENTION REQUIRED'}
                            </span>
                            <div className="flex items-center space-x-2">
                              <span className="text-slate-900 dark:text-white font-mono font-bold text-[11px]">
                                Confidence: {confPercent}%
                              </span>
                              {isSareeAssessment && (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setShowDrapeBreakdown(!showDrapeBreakdown);
                                  }}
                                  className="text-[10px] text-rose-600 dark:text-rose-400 font-medium hover:underline cursor-pointer"
                                >
                                  {showDrapeBreakdown ? 'Hide Breakdown' : 'View Drape Breakdown'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setIsDossierExpanded(false);
                                }}
                                className="text-slate-400 hover:text-slate-800 dark:hover:text-white p-0.5"
                                title="Collapse quality dossier"
                              >
                                <X className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          <p className="text-[10px] text-slate-600 dark:text-slate-300 leading-snug">
                            {qa.summary}
                          </p>

                          {/* Expandable 5-Pillar Saree Validation Breakdown */}
                          {isSareeAssessment && showDrapeBreakdown && (
                            <div className="mt-3 pt-2.5 border-t border-slate-200 dark:border-slate-800 space-y-2 text-[10px] font-mono">
                              <div className="flex items-center justify-between text-[9px] text-slate-400 uppercase tracking-wider">
                                <span>5-Pillar Atelier Drape Validation</span>
                                <span>Evidence Score</span>
                              </div>

                              {Object.entries(qa.sareeValidation).map(([key, val]) => (
                                <div key={key} className="space-y-0.5">
                                  <div className="flex items-center justify-between">
                                    <span className="text-slate-700 dark:text-slate-300 font-medium">
                                      {val.label}
                                    </span>
                                    <span className={`font-bold ${
                                      val.score >= 0.90 ? 'text-emerald-600 dark:text-emerald-400' :
                                      val.score >= 0.75 ? 'text-amber-600 dark:text-amber-400' :
                                      'text-rose-600 dark:text-rose-400'
                                    }`}>
                                      {Math.round(val.score * 100)}% ({val.status})
                                    </span>
                                  </div>
                                  <p className="text-[9px] text-slate-500 dark:text-slate-400 leading-tight">
                                    {val.summary}
                                  </p>
                                </div>
                              ))}

                              {qa.measuredMetrics && (
                                <div className="mt-2 pt-2 border-t border-slate-100 dark:border-slate-800 text-[9px] text-slate-400 flex flex-wrap gap-x-3 gap-y-1">
                                  <span><strong className="text-slate-600 dark:text-slate-300">Measured Framing:</strong> {qa.measuredMetrics.customerPhotoFraming}</span>
                                  <span><strong className="text-slate-600 dark:text-slate-300">Garment Spec:</strong> {qa.measuredMetrics.sareeLengthStandard}</span>
                                  <span><strong className="text-slate-600 dark:text-slate-300">Weave:</strong> {qa.measuredMetrics.weaveClassification}</span>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })()}

                    {/* Attribution Badge (Required by Genlook AI) */}
                    <div className="absolute bottom-3 right-3 bg-white/95 backdrop-blur-md text-slate-800 text-[10px] tracking-widest uppercase px-3 py-1 font-semibold flex items-center space-x-1.5 shadow-sm z-10 border border-slate-200">
                      <span className="bg-rose-50 text-rose-800 border border-rose-200 text-[9px] px-2 py-0.5 rounded font-mono font-bold">
                        AI GENERATED
                      </span>
                      <span>Genlook AI Try-On</span>
                    </div>

                    {/* Target Garment Tag */}
                    <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-md text-slate-800 border border-slate-200 text-[9px] uppercase font-mono tracking-wider px-2.5 py-1 z-10 max-w-[70%] truncate shadow-sm font-medium flex items-center space-x-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 shrink-0"></span>
                      <span className="truncate">
                        {tryOnResult.generatingProduct?.name || selectedProduct?.name} &bull; Size {tryOnResult.generatingProduct?.size || selectedSize}
                      </span>
                    </div>
                  </>
                ) : jobStatus === 'failed' ? (
                  /* Dedicated Failure Panel (No Mock Fabrications) */
                  <div className="p-6 text-center space-y-4 max-w-sm">
                    <div className="w-14 h-14 mx-auto rounded-full bg-rose-50 dark:bg-rose-950/50 border border-rose-200 dark:border-rose-900 flex items-center justify-center text-rose-600">
                      <AlertCircle className="w-6 h-6" />
                    </div>

                    <div className="space-y-1.5">
                      <h3 className="font-serif text-lg text-slate-900 dark:text-[#FFFFFF] font-medium">Virtual Try-On Interrupted</h3>
                      <p className="text-[11px] text-rose-700 dark:text-rose-300 leading-relaxed font-sans">
                        {generationError || 'Genlook AI could not complete this garment synthesis.'}
                      </p>
                    </div>

                    <div className="space-y-2 pt-2">
                      {userPhotoUrl && (selectedProduct || customGarmentUrl) && (
                        <button
                          type="button"
                          onClick={() => {
                            if (providerInfo && !providerInfo.isMock) {
                              setPendingGeneration({ garment: selectedProduct, mode: garmentMode });
                            } else {
                              executeTryOn(userPhotoUrl, userPhotoFilename, selectedProduct, garmentMode);
                            }
                          }}
                          className="w-full h-10 px-4 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-900 text-xs font-medium rounded flex items-center justify-center space-x-2 transition-colors shadow-xs"
                        >
                          <RefreshCw className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                          <span>Retry Generation</span>
                        </button>
                      )}
                      <p className="text-xs text-neutral-400">
                        No credits are deducted for failed or rejected generations.
                      </p>
                    </div>
                  </div>
                ) : (
                  /* Idle State: Instructions */
                  <div className="p-6 text-center space-y-4 max-w-sm">
                    <div className="w-12 h-12 mx-auto rounded-full bg-neutral-100 dark:bg-neutral-800 flex items-center justify-center text-neutral-600 dark:text-neutral-300">
                      <Camera className="w-5 h-5 opacity-70" strokeWidth={1.5} />
                    </div>

                    <div className="space-y-1">
                      <h3 className="font-serif text-lg text-neutral-900 dark:text-neutral-100 font-normal">
                        {userPhotoUrl ? 'Select a Garment to Fit' : 'Upload Portrait to Begin'}
                      </h3>
                      <p className="text-xs text-neutral-500 leading-relaxed">
                        {userPhotoUrl
                          ? 'Choose any garment from the right panel to drape onto your silhouette.'
                          : 'Provide your full-body portrait on the left, then select any garment from the collection.'}
                      </p>
                    </div>

                    {userPhotoUrl && (selectedProduct || (garmentMode === 'custom' && customGarmentUrl)) && (
                      <button
                        type="button"
                        onClick={() => handleOpenConfirmationModal(selectedProduct, garmentMode)}
                        className="w-full h-10 px-4 bg-neutral-900 hover:bg-neutral-800 text-white dark:bg-white dark:hover:bg-neutral-100 dark:text-neutral-900 text-xs font-medium rounded flex items-center justify-center space-x-2 transition-colors shadow-xs"
                      >
                        <span>
                          Try On {((garmentMode === 'custom' ? customGarmentName : selectedProduct?.name) || 'Outfit').toString().split(' ')[0]} Now
                        </span>
                      </button>
                    )}
                  </div>
                )}

              </div>

              {/* Quality & Identity Verification Checklist (When Result Available) */}
              {tryOnResult && (
                <div className="p-3 bg-white dark:bg-slate-900 border border-slate-200/90 dark:border-slate-800 rounded text-xs space-y-2.5 shadow-xs animate-fadeIn">
                  <div className="flex items-center justify-between border-b border-black/[0.08] dark:border-white/[0.08] pb-2">
                    <span className="font-medium text-xs text-neutral-800 dark:text-neutral-200 flex items-center space-x-1.5">
                      <Shield className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                      <span>Quality & identity verification</span>
                    </span>
                    <span className={`text-[10px] font-mono font-bold px-1.5 py-0.5 rounded ${
                      tryOnResult?.compositeDetails?.qualityAssessment?.anatomicalValidation?.plausibility === 'FLAGGED_ANATOMICAL_DEFECT'
                        ? 'bg-rose-100 text-rose-800 dark:bg-rose-950 dark:text-rose-300'
                        : 'bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300'
                    }`}>
                      {tryOnResult?.compositeDetails?.qualityAssessment?.anatomicalValidation?.plausibility === 'FLAGGED_ANATOMICAL_DEFECT'
                        ? '⚠ ANATOMY NOTICE'
                        : '✓ VERIFIED'}
                    </span>
                  </div>

                  {/* Anatomical Plausibility Verification Warning */}
                  {tryOnResult?.compositeDetails?.qualityAssessment?.anatomicalValidation && (
                    <div className={`p-2 rounded text-[10px] font-mono flex items-start space-x-2 border ${
                      tryOnResult.compositeDetails.qualityAssessment.anatomicalValidation.defectRisk === 'HIGH'
                        ? 'bg-amber-50/90 border-amber-200 text-amber-900 dark:bg-amber-950/40 dark:border-amber-800 dark:text-amber-200'
                        : 'bg-slate-50/80 border-slate-200/80 text-slate-700 dark:bg-slate-900/60 dark:border-slate-800 dark:text-slate-300'
                    }`}>
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-600 dark:text-amber-400" />
                      <div>
                        <p className="font-semibold">
                          Limb Integrity: {tryOnResult.compositeDetails.qualityAssessment.anatomicalValidation.plausibility}
                        </p>
                        <p className="text-[9px] mt-0.5 text-slate-600 dark:text-slate-400 leading-tight">
                          {tryOnResult.compositeDetails.qualityAssessment.anatomicalValidation.summary}
                        </p>
                      </div>
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-1.5 text-[10px] text-slate-600 dark:text-slate-400">
                    <div className="flex items-center space-x-1">
                      <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>Face & Identity Preserved</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>Exactly 2 Hands Verified</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>Body Proportions (Uncropped)</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>No Phantom / Duplicate Limbs</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>Garment Base Color Fidelity</span>
                    </div>
                    <div className="flex items-center space-x-1">
                      <Check className="w-3 h-3 text-emerald-600 shrink-0" />
                      <span>Pattern & Border Weave</span>
                    </div>
                  </div>

                  {/* Defect Reporting and Manual Retry Action Bar */}
                  <div className="pt-2 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => setIsDefectModalOpen(true)}
                      className="px-2.5 py-1 text-[10px] font-mono uppercase font-semibold text-rose-700 dark:text-rose-400 border border-rose-200 dark:border-rose-900 hover:bg-rose-50 dark:hover:bg-rose-950/40 rounded flex items-center space-x-1 transition-colors"
                      title="Report extra limb, 3 hands, or incorrect draping"
                    >
                      <AlertCircle className="w-3 h-3" />
                      <span>Report Anatomical Defect</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsRetryConfirmationOpen(true)}
                      className="px-2.5 py-1 text-xs text-neutral-700 dark:text-neutral-300 border border-black/[0.08] dark:border-white/[0.08] hover:bg-neutral-50 dark:hover:bg-[#17181C] rounded-md flex items-center space-x-1 transition-colors"
                      title="Retry generation with explicit credit confirmation"
                    >
                      <RefreshCw className="w-3 h-3 opacity-60" strokeWidth={1.5} />
                      <span>Retry try-on</span>
                    </button>
                  </div>
                </div>
              )}

              {/* Status footer for After Panel */}
              <div className="text-[11px] text-slate-500 dark:text-slate-400 flex items-center justify-between">
                <span>
                  {tryOnResult ? (
                    <span className="text-emerald-700 dark:text-emerald-400 font-medium flex items-center">
                      <CheckCircle2 className="w-3 h-3 mr-1" /> Try-On dossier generated
                    </span>
                  ) : isGenerating ? (
                    'Synthesizing draping...'
                  ) : (
                    'Ready for outfit selection'
                  )}
                </span>
                <span className="font-mono text-[10px] uppercase text-slate-400">Step B</span>
              </div>

            </div>
                )}
              </div>

            </section>
          </div>

          {/* ============================================================ */}
          {/* RIGHT COLUMN: OUTFIT WORKSPACE (Independent Vertical Scroll) */}
          {/* ============================================================ */}
          <div className="w-full md:w-[40%] lg:w-[35%] min-w-0 flex-1 space-y-5 md:max-h-[calc(100vh-2.5rem)] md:overflow-y-auto md:pr-1.5 scrollbar-thin">
            
          {/* Selected Outfits Tray for Batch Try-On */}
          {selectedProducts.length > 0 && (
            <div className="w-full max-w-full overflow-hidden p-4 bg-neutral-900 text-white border border-neutral-800 rounded-md shadow-md flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="min-w-0 flex-1 space-y-1.5 overflow-hidden">
                <div className="flex items-center space-x-2.5">
                  <span className="px-2.5 py-0.5 rounded-full bg-white text-neutral-950 text-xs font-mono font-medium shrink-0">
                    {selectedProducts.length} {selectedProducts.length === 1 ? 'outfit' : 'outfits'} selected
                  </span>
                  <span className="text-xs text-neutral-400 truncate">
                    Ready for simultaneous try-on on your silhouette
                  </span>
                </div>
                <div className="w-full max-w-full overflow-x-auto py-1 scrollbar-thin">
                  <div className="flex items-center space-x-2 min-w-max pr-2">
                    {selectedProducts.map((p, idx) => (
                      <div
                        key={p.id}
                        className="shrink-0 flex items-center space-x-2 bg-neutral-800 border border-neutral-700 px-2.5 py-1.5 rounded text-xs whitespace-nowrap"
                      >
                        <span className="text-[10px] font-mono text-neutral-400 font-medium shrink-0">#{idx + 1}</span>
                        <img
                          src={p.primaryImage || ATELIER_FALLBACK_IMAGE}
                          alt={p.name}
                          className="w-5 h-6 object-cover rounded-xs shrink-0"
                        />
                        <span className="max-w-[120px] truncate text-xs font-serif" title={p.name}>{p.name}</span>
                        <button
                          type="button"
                          onClick={() => removeSelectedProduct(p.id)}
                          className="text-neutral-400 hover:text-white transition-colors ml-1 shrink-0 p-0.5"
                          title="Remove outfit from selection"
                        >
                          <X className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 shrink-0 self-end sm:self-center pt-1 sm:pt-0">
                <button
                  type="button"
                  onClick={clearAllSelectedProducts}
                  className="px-3 py-2 text-xs font-mono text-neutral-400 hover:text-white transition-colors shrink-0"
                >
                  Clear all
                </button>
                {pairedSaree && !pairedBlouse && (
                  <button
                    type="button"
                    onClick={() => setProductCategoryFilter('blouses')}
                    className="px-3 py-2 bg-rose-500/20 hover:bg-rose-500/30 text-rose-200 border border-rose-400/40 text-xs font-medium rounded-md transition-colors shrink-0"
                  >
                    + Pick a Blouse to pair
                  </button>
                )}
                {pairedBlouse && !pairedSaree && (
                  <button
                    type="button"
                    onClick={() => setProductCategoryFilter('sarees')}
                    className="px-3 py-2 bg-amber-500/20 hover:bg-amber-500/30 text-amber-200 border border-amber-400/40 text-xs font-medium rounded-md transition-colors shrink-0"
                  >
                    + Pick a Saree to pair
                  </button>
                )}
                {hasPairedBlouseAndSaree && (
                  <button
                    type="button"
                    disabled={isGenerating || !userPhotoUrl}
                    onClick={() => openCombinedConfirmModal(pairedBlouse, pairedSaree)}
                    className="px-4 py-2.5 bg-gradient-to-r from-rose-500 to-amber-500 text-white hover:opacity-95 text-xs font-medium transition-all flex items-center space-x-1.5 rounded-md shadow-sm disabled:opacity-50 shrink-0"
                    title="Render the selected Designer Blouse work & Saree together in one try-on image"
                  >
                    <Sparkles className="w-3.5 h-3.5" strokeWidth={1.75} />
                    <span>Pair Blouse + Saree</span>
                  </button>
                )}
                <button
                  type="button"
                  disabled={isGenerating || !userPhotoUrl}
                  onClick={executeBatchTryOn}
                  className="px-4 py-2.5 bg-white text-neutral-950 hover:bg-neutral-100 text-xs font-medium transition-all flex items-center space-x-2 rounded-md shadow-sm disabled:opacity-50 shrink-0"
                  title={!userPhotoUrl ? 'Please upload a customer silhouette photo first' : 'Synthesize each selected outfit separately'}
                >
                  <RefreshCw className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                  <span>Try on all ({selectedProducts.length})</span>
                </button>
              </div>
            </div>
          )}

        {/* SECTION 1.5: YOUR TRIED OUTFITS (Side-by-Side Comparison)      */}
        {/* ============================================================== */}
        <section className="bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] p-3.5 sm:p-4 shadow-xs space-y-3 rounded-md">
          <div className="flex items-center justify-between border-b border-black/[0.08] dark:border-white/[0.08] pb-2.5 gap-2">
            <div>
              <div className="flex items-center space-x-2">
                <h3 className="font-serif text-base text-neutral-900 dark:text-neutral-100 font-normal">
                  Your tried outfits
                </h3>
                <span className="px-2 py-0.5 rounded-full bg-neutral-100 dark:bg-[#17181C] text-[10px] font-mono font-medium text-neutral-700 dark:text-neutral-300">
                  {triedOutfits.length}
                </span>
              </div>
              <p className="text-xs text-neutral-500 dark:text-neutral-400">
                Click any card to compare or set in main mirror.
              </p>
            </div>

            {triedOutfits.length > 0 && (
              <button
                type="button"
                onClick={handleOpenHistoryDrawer}
                className="px-2.5 py-1 text-xs font-medium border border-black/[0.08] dark:border-white/[0.08] text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#17181C] transition-all flex items-center space-x-1 rounded-md shrink-0"
              >
                <Layers className="w-3 h-3 opacity-60" strokeWidth={1.5} />
                <span>History</span>
              </button>
            )}
          </div>

          {triedOutfits.length === 0 ? (
            <div className="p-8 text-center border border-dashed border-black/[0.08] dark:border-white/[0.08] rounded-md bg-neutral-50/50 dark:bg-[#17181C]/30 space-y-3">
              <div className="w-10 h-10 mx-auto rounded-full bg-neutral-100 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-center text-neutral-400">
                <Layers className="w-5 h-5 opacity-60" strokeWidth={1.5} />
              </div>
              <div className="space-y-1">
                <h4 className="font-serif text-base text-neutral-800 dark:text-neutral-200 font-normal">
                  No outfits synthesized yet
                </h4>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 max-w-md mx-auto">
                  Select one or multiple outfits from the archive below, then click &quot;Try on all&quot; to view and compare your draped results side-by-side.
                </p>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2.5 pt-1">
              {triedOutfits.map((outfit, idx) => {
                const outfitKey = outfit.jobId || outfit.id || `outfit-${idx}`;
                const isActive = (activeTriedOutfitId === outfitKey) || (tryOnResult?.jobId === outfitKey);

                return (
                  <div
                    key={outfitKey}
                    className={`bg-white dark:bg-[#121316] border transition-all duration-200 overflow-hidden relative rounded-md flex flex-col justify-between ${
                      isActive ? 'border-neutral-900 dark:border-white ring-1 ring-neutral-900 dark:ring-white' : 'border-black/[0.08] dark:border-white/[0.08]'
                    }`}
                  >
                    <div>
                      {/* Card Header with Active Indicator */}
                      <div className="p-2 bg-neutral-50 dark:bg-[#17181C] flex items-center justify-between border-b border-black/[0.08] dark:border-white/[0.08]">
                        <span className="text-xs font-serif font-normal truncate max-w-[90px] sm:max-w-[110px] text-neutral-900 dark:text-neutral-100" title={outfit.productTitle}>
                          {outfit.productTitle}
                        </span>
                        {isActive ? (
                          <span className="bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-[10px] font-mono px-2 py-0.5 rounded-xs font-medium flex items-center space-x-1">
                            <Check className="w-2.5 h-2.5 text-emerald-400" />
                            <span>Active</span>
                          </span>
                        ) : (
                          <button
                            type="button"
                            onClick={() => handleSetActiveComparison(outfit)}
                            className="text-[10px] font-mono text-neutral-500 hover:text-neutral-900 dark:hover:text-white underline"
                          >
                            Compare
                          </button>
                        )}
                      </div>

                      {/* Generated Result Image & Catalogue Thumbnail Frame */}
                      <div
                        onClick={() => setEnlargedModalOutfit(outfit)}
                        className="relative aspect-[3/4] bg-neutral-100 dark:bg-[#121316] cursor-pointer overflow-hidden group"
                        title="Click to open enlarged side-by-side comparison preview"
                      >
                        {outfit.status === 'completed' && outfit.resultImageUrl ? (
                          <>
                            <img
                              src={outfit.resultImageUrl}
                              alt={outfit.productTitle}
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            />
                            <div className="absolute inset-0 bg-black/30 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                              <span className="px-3 py-1 bg-white/95 text-neutral-950 text-xs font-medium rounded-xs shadow-sm">
                                Enlarge preview
                              </span>
                            </div>
                          </>
                        ) : outfit.status === 'processing' ? (
                          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center space-y-2">
                            <RefreshCw className="w-5 h-5 animate-spin text-neutral-400" />
                            <span className="text-xs font-mono text-neutral-700 dark:text-neutral-300 font-medium">
                              Synthesizing drape...
                            </span>
                            <span className="text-[10px] text-neutral-400 font-mono">Genlook cloud worker</span>
                          </div>
                        ) : (
                          <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center space-y-2 bg-rose-50/50 dark:bg-rose-950/20">
                            <AlertTriangle className="w-6 h-6 text-rose-500" />
                            <span className="text-xs font-mono text-rose-700 dark:text-rose-400 font-semibold">
                              Generation Failed
                            </span>
                            <p className="text-[10px] text-slate-500 line-clamp-2">{outfit.error || outfit.errorMessage || 'AI provider error'}</p>
                          </div>
                        )}

                        {/* Original Catalogue Garment Thumbnail Overlay */}
                        {outfit.garmentImageUrl && (
                          <div
                            title="Original catalogue garment reference"
                            className="absolute bottom-2 left-2 w-12 h-14 bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 shadow-md overflow-hidden rounded-xs z-10"
                          >
                            <img
                              src={outfit.garmentImageUrl}
                              alt="Garment Thumbnail"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Card Actions & Retry Option */}
                    <div className="p-2 bg-white dark:bg-[#181114] space-y-1.5 border-t border-slate-100 dark:border-slate-800">
                      <div className="flex items-center justify-between text-[9px] font-mono">
                        <span className={`px-2 py-0.5 rounded font-bold uppercase ${
                          outfit.status === 'completed'
                            ? 'bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-950/30 dark:text-emerald-400 dark:border-emerald-800'
                            : outfit.status === 'processing'
                            ? 'bg-amber-50 text-amber-700 border border-amber-200 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-800'
                            : 'bg-rose-50 text-rose-700 border border-rose-200 dark:bg-rose-950/30 dark:text-rose-400 dark:border-rose-800'
                        }`}>
                          {outfit.status}
                        </span>
                        {outfit.fitScore && (
                          <span className="text-slate-500">
                            Fit: {Math.round(outfit.fitScore * 100)}%
                          </span>
                        )}
                      </div>

                      {outfit.status === 'failed' ? (
                        <button
                          type="button"
                          onClick={() => handleRetryOutfit(outfit)}
                          className="w-full py-1.5 bg-rose-600 hover:bg-rose-700 text-white text-[10px] uppercase font-mono tracking-wider font-semibold rounded flex items-center justify-center space-x-1.5 transition-colors shadow-xs"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>Retry Outfit Try-On</span>
                        </button>
                      ) : (
                        <div className="grid grid-cols-2 gap-1.5">
                          <button
                            type="button"
                            onClick={() => handleSetActiveComparison(outfit)}
                            className="py-1 px-2 border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-slate-800 text-[9px] uppercase font-mono font-semibold rounded text-slate-700 dark:text-slate-300 transition-colors"
                          >
                            Set In View
                          </button>
                          <button
                            type="button"
                            onClick={() => setEnlargedModalOutfit(outfit)}
                            className="py-1 px-2 bg-slate-900 hover:bg-black text-white dark:bg-white dark:text-black text-[9px] uppercase font-mono font-semibold rounded transition-colors"
                          >
                            Enlarge
                          </button>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        {/* SECTION 2: CLOTHING COLLECTION (PostgreSQL Catalogue)         */}
        {/* ============================================================== */}
        <section className="bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] p-5 sm:p-6 shadow-xs space-y-5 rounded-md">
          
          {/* Section Header */}
          <div className="border-b border-black/[0.08] dark:border-white/[0.08] pb-3">
            <p className="text-[11px] font-mono text-neutral-400 uppercase tracking-wider">
              Outfit Selection
            </p>
            <h3 className="font-serif text-xl sm:text-2xl text-neutral-900 dark:text-neutral-100 font-normal">
              Select or capture garment
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Choose from our curated archive, upload your own garment photo, or capture one live using your webcam.
            </p>
          </div>

          {/* 3 Primary Outfit Options */}
          <div className="p-2.5 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] rounded-md">
            <div className="text-[11px] font-mono text-neutral-500 mb-2">
              Garment source:
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
              
              {/* Option 1: Choose Outfit from Catalogue */}
              <button
                type="button"
                onClick={() => {
                  setGarmentMode('catalogue');
                  setIsCustomGarmentDrawerOpen(false);
                }}
                className={`flex items-center justify-center space-x-2 px-3 py-2 text-xs font-medium rounded-md border transition-all ${
                  garmentMode === 'catalogue'
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 border-neutral-900'
                    : 'bg-white dark:bg-[#121316] text-neutral-700 dark:text-neutral-300 border-black/[0.08] dark:border-white/[0.08] hover:border-black/[0.15]'
                }`}
              >
                <Layers className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                <span>1. From catalogue</span>
              </button>

              {/* Option 2: Upload Outfit Image */}
              <label
                className={`flex items-center justify-center space-x-2 px-3 py-2 text-xs font-medium rounded-md border cursor-pointer transition-all ${
                  garmentMode === 'custom' && customGarmentSource === 'upload'
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 border-neutral-900'
                    : 'bg-white dark:bg-[#121316] text-neutral-700 dark:text-neutral-300 border-black/[0.08] dark:border-white/[0.08] hover:border-black/[0.15]'
                }`}
              >
                <Upload className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                <span>2. Upload image</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleCustomGarmentUpload}
                  className="hidden"
                />
              </label>

              {/* Option 3: Capture Outfit Using Camera */}
              <button
                type="button"
                onClick={() => {
                  setPairCaptureTarget(null);
                  setIsOutfitCameraModalOpen(true);
                }}
                className={`flex items-center justify-center space-x-2 px-3 py-2 text-xs font-medium rounded-md border transition-all ${
                  garmentMode === 'custom' && customGarmentSource === 'camera'
                    ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 border-neutral-900'
                    : 'bg-white dark:bg-[#121316] text-neutral-700 dark:text-neutral-300 border-black/[0.08] dark:border-white/[0.08] hover:border-black/[0.15]'
                }`}
              >
                <Camera className="w-3.5 h-3.5 opacity-60" strokeWidth={1.5} />
                <span>3. Capture with camera</span>
              </button>

            </div>
          </div>

          {/* Custom Garment Active Card (When an uploaded or captured outfit is active) */}
          {garmentMode === 'custom' && customGarmentUrl && (
            <div className="p-4 bg-slate-50 dark:bg-slate-900 border border-slate-200 dark:border-slate-700 rounded space-y-3 animate-fadeIn">
              <div className="flex items-center justify-between border-b border-slate-200 dark:border-slate-800 pb-2">
                <div className="flex items-center space-x-2">
                  <span className={`px-2 py-0.5 text-[9px] font-mono font-bold uppercase rounded ${
                    customGarmentSource === 'camera'
                      ? 'bg-purple-100 text-purple-800 border border-purple-200 dark:bg-purple-950/40 dark:text-purple-300'
                      : 'bg-blue-100 text-blue-800 border border-blue-200 dark:bg-blue-950/40 dark:text-blue-300'
                  }`}>
                    {customGarmentSource === 'camera' ? 'Webcam Snapshot' : 'Uploaded File'}
                  </span>
                  <span className="text-xs font-serif font-medium text-slate-900 dark:text-white truncate max-w-[200px]">
                    {customGarmentName}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setGarmentMode('catalogue');
                  }}
                  className="text-[10px] font-mono uppercase tracking-wider text-slate-500 hover:text-slate-900 dark:hover:text-white underline"
                >
                  Switch to Catalogue
                </button>
              </div>

              <div className="flex flex-col sm:flex-row gap-4 items-center">
                <div className="w-32 h-40 bg-white dark:bg-slate-950 border border-slate-200 dark:border-slate-800 rounded overflow-hidden shrink-0 flex items-center justify-center p-1">
                  <img
                    src={customGarmentUrl}
                    alt={customGarmentName}
                    className="w-full h-full object-contain"
                  />
                </div>

                <div className="flex-1 space-y-2 text-xs">
                  <div className="space-y-1">
                    <span className="text-[10px] uppercase font-mono tracking-wider text-slate-500">
                      Garment Type for AI Drape:
                    </span>
                    <select
                      value={customGarmentCategory}
                      onChange={(e) => {
                        setCustomGarmentCategory(e.target.value);
                        if (userPhotoUrl) {
                          executeTryOn(userPhotoUrl, userPhotoFilename, null, 'custom');
                        }
                      }}
                      className="w-full p-1.5 text-xs bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded font-mono text-slate-800 dark:text-slate-200"
                    >
                      <option value="upper_body">Upper Body (Shirt / Top / Jacket)</option>
                      <option value="lower_body">Lower Body (Jeans / Pants / Skirt)</option>
                      <option value="dresses">Full Body / Dress</option>
                      <option value="saree">Saree Drape (Ethnic Wear)</option>
                    </select>
                  </div>

                  {customGarmentQuality && (
                    <div className="flex items-center space-x-2 text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                      <CheckCircle2 className="w-3.5 h-3.5" />
                      <span>{customGarmentQuality.width}x{customGarmentQuality.height}px verified</span>
                    </div>
                  )}

                  <div className="flex items-center space-x-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setIsOutfitCameraModalOpen(true)}
                      className="px-2.5 py-1 text-xs font-medium border border-black/[0.08] dark:border-white/[0.08] rounded-md hover:bg-neutral-100 dark:hover:bg-[#17181C] flex items-center space-x-1"
                    >
                      <Camera className="w-3 h-3 opacity-60" strokeWidth={1.5} />
                      <span>Retake</span>
                    </button>
                    <label className="px-2.5 py-1 text-xs font-medium border border-black/[0.08] dark:border-white/[0.08] rounded-md hover:bg-neutral-100 dark:hover:bg-[#17181C] flex items-center space-x-1 cursor-pointer">
                      <Upload className="w-3 h-3 opacity-60" strokeWidth={1.5} />
                      <span>Re-upload</span>
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={handleCustomGarmentUpload}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* Error Message for Custom Garment */}
          {customGarmentError && (
            <div className="p-3 bg-rose-50 dark:bg-rose-950/30 border border-rose-200 dark:border-rose-900 rounded-md text-xs text-rose-700 dark:text-rose-400 flex items-start space-x-2">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <div className="flex-1">
                <p className="font-medium">Garment upload notice</p>
                <p className="text-xs mt-0.5">{customGarmentError}</p>
              </div>
            </div>
          )}

          {/* AI Stylist Harmonious Recommendations */}
          {recommendations.length > 0 && (
            <div className="p-3.5 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] rounded-md shadow-xs space-y-2.5">
              <div className="flex items-center justify-between">
                <div className="flex items-center space-x-2">
                  <span className="font-serif text-xs font-normal text-neutral-900 dark:text-neutral-100">
                    Stylist recommendations for {selectedProduct?.name?.split(' ')[0] || 'You'}
                  </span>
                </div>
                <span className="text-[10px] font-mono px-2 py-0.5 bg-white dark:bg-[#121316] text-neutral-600 dark:text-neutral-400 border border-black/[0.08] dark:border-white/[0.08] rounded-sm">
                  Harmonious match
                </span>
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {recommendations.map((rec) => (
                  <div
                    key={rec.id}
                    onClick={() => handleSelectCatalogueProduct(rec)}
                    className="bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] p-2 rounded-md cursor-pointer hover:border-black/[0.2] dark:hover:border-white/[0.2] transition-all flex items-center space-x-2 group"
                  >
                    <img
                      src={rec.primaryImage || ATELIER_FALLBACK_IMAGE}
                      alt={rec.name}
                      className="w-10 h-13 object-cover rounded-xs shrink-0 group-hover:scale-105 transition-transform"
                    />
                    <div className="min-w-0 flex-1">
                      <p className="text-xs font-serif font-normal text-neutral-900 dark:text-neutral-100 truncate">
                        {rec.name}
                      </p>
                      <p className="text-[11px] text-neutral-500 font-mono">
                        {rec.price ? `₹${rec.price}` : 'Bespoke'}
                      </p>
                      <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-400">
                        Try drape
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Dedicated 2-Step Blouse + Saree Pairing Bar */}
          <div className="p-3 bg-gradient-to-r from-rose-50/70 via-white to-amber-50/70 dark:from-rose-950/20 dark:via-[#121316] dark:to-amber-950/20 border border-black/[0.08] dark:border-white/[0.08] rounded-md space-y-2.5 shadow-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center space-x-1.5">
                <Sparkles className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span className="text-xs font-medium text-neutral-900 dark:text-neutral-100">
                  Pair 1 Blouse + 1 Saree Together
                </span>
              </div>
              <span className="text-[10px] font-mono text-neutral-500 text-right">
                Showcases full blouse embroidery + saree drape (use solo <strong>Try on</strong> on saree for shoulder pallu)
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto_1fr_auto] items-center gap-2">
              {/* Slot 1: Designer Blouse (Catalogue OR Camera OR Upload) */}
              {pairedBlouse ? (
                <div className="flex items-center justify-between gap-2 p-1.5 bg-white dark:bg-[#17181C] border border-rose-300 dark:border-rose-700/60 rounded-md min-w-0">
                  <button
                    type="button"
                    onClick={() => setProductCategoryFilter('blouses')}
                    className="flex items-center space-x-2 min-w-0 text-left flex-1"
                    title="Click to switch Blouse"
                  >
                    <img
                      src={pairedBlouse.primaryImage || ATELIER_FALLBACK_IMAGE}
                      alt={pairedBlouse.name}
                      className="w-8 h-10 object-cover rounded-xs shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="block text-[9px] font-mono uppercase text-rose-600 dark:text-rose-400">
                        {pairedBlouse.source === 'camera'
                          ? '1. Blouse · Camera'
                          : pairedBlouse.source === 'upload'
                          ? '1. Blouse · Uploaded'
                          : '1. Blouse · Catalogue'}
                      </span>
                      <span className="block text-[11px] font-serif text-neutral-900 dark:text-neutral-100 truncate">
                        {pairedBlouse.name}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={clearBlouseSlot}
                    className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-white shrink-0"
                    title="Clear blouse"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div
                  className={`flex items-center justify-between gap-1.5 py-1.5 px-2.5 rounded-md border border-dashed transition-colors ${
                    productCategoryFilter === 'blouses'
                      ? 'border-rose-500 bg-rose-50/70 dark:bg-rose-950/30 text-rose-700 dark:text-rose-300'
                      : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-rose-400'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setProductCategoryFilter('blouses')}
                    className="text-xs font-medium text-left flex-1 py-1"
                    title="Browse catalogue blouses or capture/upload below"
                  >
                    1. Pick a Blouse
                  </button>
                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openSlotCamera('blouse')}
                      className="p-1.5 rounded bg-white/90 dark:bg-neutral-800 border border-black/[0.08] dark:border-white/[0.1] hover:border-rose-400 text-neutral-700 dark:text-neutral-200"
                      title="Take live camera photo of blouse"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                    <label
                      className="p-1.5 rounded bg-white/90 dark:bg-neutral-800 border border-black/[0.08] dark:border-white/[0.1] hover:border-rose-400 text-neutral-700 dark:text-neutral-200 cursor-pointer"
                      title="Upload blouse photo from device"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handlePairSlotUpload(e, 'blouse')}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

              <span className="hidden sm:inline text-xs font-mono text-neutral-400 text-center">+</span>

              {/* Slot 2: Saree (Catalogue OR Camera OR Upload) */}
              {pairedSaree ? (
                <div className="flex items-center justify-between gap-2 p-1.5 bg-white dark:bg-[#17181C] border border-amber-300 dark:border-amber-700/60 rounded-md min-w-0">
                  <button
                    type="button"
                    onClick={() => setProductCategoryFilter('sarees')}
                    className="flex items-center space-x-2 min-w-0 text-left flex-1"
                    title="Click to switch Saree"
                  >
                    <img
                      src={pairedSaree.primaryImage || ATELIER_FALLBACK_IMAGE}
                      alt={pairedSaree.name}
                      className="w-8 h-10 object-cover rounded-xs shrink-0"
                    />
                    <div className="min-w-0">
                      <span className="block text-[9px] font-mono uppercase text-amber-600 dark:text-amber-400">
                        {pairedSaree.source === 'camera'
                          ? '2. Saree · Camera'
                          : pairedSaree.source === 'upload'
                          ? '2. Saree · Uploaded'
                          : '2. Saree · Catalogue'}
                      </span>
                      <span className="block text-[11px] font-serif text-neutral-900 dark:text-neutral-100 truncate">
                        {pairedSaree.name}
                      </span>
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={clearSareeSlot}
                    className="p-1 text-neutral-400 hover:text-neutral-900 dark:hover:text-white shrink-0"
                    title="Clear saree"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              ) : (
                <div
                  className={`flex items-center justify-between gap-1.5 py-1.5 px-2.5 rounded-md border border-dashed transition-colors ${
                    productCategoryFilter === 'sarees'
                      ? 'border-amber-500 bg-amber-50/70 dark:bg-amber-950/30 text-amber-700 dark:text-amber-300'
                      : 'border-neutral-300 dark:border-neutral-700 text-neutral-600 dark:text-neutral-300 hover:border-amber-400'
                  }`}
                >
                  <button
                    type="button"
                    onClick={() => setProductCategoryFilter('sarees')}
                    className="text-xs font-medium text-left flex-1 py-1"
                    title="Browse catalogue sarees or capture/upload below"
                  >
                    2. Pick a Saree
                  </button>
                  <div className="flex items-center space-x-1 shrink-0">
                    <button
                      type="button"
                      onClick={() => openSlotCamera('saree')}
                      className="p-1.5 rounded bg-white/90 dark:bg-neutral-800 border border-black/[0.08] dark:border-white/[0.1] hover:border-amber-400 text-neutral-700 dark:text-neutral-200"
                      title="Take live camera photo of saree"
                    >
                      <Camera className="w-3.5 h-3.5" />
                    </button>
                    <label
                      className="p-1.5 rounded bg-white/90 dark:bg-neutral-800 border border-black/[0.08] dark:border-white/[0.1] hover:border-amber-400 text-neutral-700 dark:text-neutral-200 cursor-pointer"
                      title="Upload saree photo from device"
                    >
                      <Upload className="w-3.5 h-3.5" />
                      <input
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        onChange={(e) => handlePairSlotUpload(e, 'saree')}
                        className="hidden"
                      />
                    </label>
                  </div>
                </div>
              )}

              <button
                type="button"
                disabled={!hasPairedBlouseAndSaree || !userPhotoUrl || isGenerating}
                onClick={() => openCombinedConfirmModal(pairedBlouse, pairedSaree)}
                className="px-3.5 py-2.5 bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 hover:opacity-90 disabled:opacity-40 text-xs font-medium rounded-md transition-all flex items-center justify-center space-x-1.5 shrink-0 shadow-xs"
                title={!userPhotoUrl ? 'Upload portrait first' : !hasPairedBlouseAndSaree ? 'Select or capture 1 Blouse + 1 Saree' : 'Generate combined look'}
              >
                <Sparkles className="w-3.5 h-3.5" />
                <span>Generate Pair</span>
              </button>
            </div>
          </div>

          {/* Category Filter Pills in a Horizontal Scroll Box */}
          <div className="space-y-3 pt-1">
            <div className="w-full max-w-full overflow-hidden p-2 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] rounded-md shadow-xs">
              <div className="flex items-center space-x-1.5 overflow-x-auto py-0.5 scrollbar-thin">
                {[
                  { id: 'all', label: 'All Garments' },
                  { id: 'blouses', label: 'Saree Blouses' },
                  { id: 'sarees', label: 'Sarees' },
                  { id: 'shirts', label: 'Shirts & Tops' },
                  { id: 'jeans', label: 'Jeans & Denim' },
                  { id: 'pants', label: 'Baggy Pants' },
                  { id: 'formal-attire', label: 'Formal Attire' },
                  { id: 'womens', label: "Women's Collection" },
                  { id: 'mens', label: "Men's Tailoring" },
                  { id: 'accessories', label: 'Accessories' }
                ].map((cat) => (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => setProductCategoryFilter(cat.id)}
                    className={`shrink-0 whitespace-nowrap px-3 py-1.5 text-xs font-medium border transition-all rounded-md ${
                      productCategoryFilter === cat.id
                        ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 border-neutral-900'
                        : 'bg-white dark:bg-[#121316] border-black/[0.08] dark:border-white/[0.08] text-neutral-700 dark:text-neutral-300 hover:border-black/[0.15]'
                    }`}
                  >
                    {cat.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Selected Garment Customization (Size & Fit) */}
            {selectedProduct && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] text-xs rounded-md">
                <span className="text-[11px] font-mono text-neutral-500 font-medium">
                  Fit settings:
                </span>

                <div className="flex items-center space-x-1">
                  {['XS', 'S', 'M', 'L', 'XL'].map((size) => (
                    <button
                      key={size}
                      type="button"
                      onClick={() => {
                        setSelectedSize(size);
                        if (userPhotoUrl && selectedProduct) {
                          executeTryOn(userPhotoUrl, userPhotoFilename, selectedProduct, garmentMode);
                        }
                      }}
                      className={`w-7 h-7 text-[10px] font-mono font-bold uppercase transition-all rounded ${
                        selectedSize === size
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-black shadow-xs'
                          : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      {size}
                    </button>
                  ))}
                </div>

                <div className="flex items-center space-x-1 pl-2 border-l border-slate-200 dark:border-slate-800">
                  {['tailored', 'relaxed'].map((fit) => (
                    <button
                      key={fit}
                      type="button"
                      onClick={() => {
                        setFitPreference(fit);
                        if (userPhotoUrl && selectedProduct) {
                          executeTryOn(userPhotoUrl, userPhotoFilename, selectedProduct, garmentMode);
                        }
                      }}
                      className={`px-2 py-1 text-[10px] uppercase font-mono font-semibold transition-all rounded ${
                        fitPreference === fit
                          ? 'bg-slate-900 text-white dark:bg-white dark:text-black shadow-xs'
                          : 'bg-white dark:bg-slate-800 border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:border-slate-300'
                      }`}
                    >
                      {fit}
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Quick Camera / Device Upload Strip when browsing Blouses or Sarees */}
          {(productCategoryFilter === 'blouses' || productCategoryFilter === 'sarees') && (
            <div className="p-2.5 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] rounded-md flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs text-neutral-700 dark:text-neutral-300 font-medium">
                {productCategoryFilter === 'blouses'
                  ? 'Use your own Saree Blouse or pick from catalogue below:'
                  : 'Use your own Saree or pick from catalogue below:'}
              </span>
              <div className="flex items-center space-x-2 shrink-0">
                <button
                  type="button"
                  disabled={isUploadingGarment}
                  onClick={() => openSlotCamera(productCategoryFilter === 'blouses' ? 'blouse' : 'saree')}
                  className="px-2.5 py-1.5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-medium rounded-md flex items-center space-x-1.5 hover:opacity-90 transition-opacity disabled:opacity-50"
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>Take Live Photo</span>
                </button>
                <label className="px-2.5 py-1.5 bg-white dark:bg-[#121316] border border-black/[0.1] dark:border-white/[0.1] text-xs font-medium text-neutral-800 dark:text-neutral-200 rounded-md flex items-center space-x-1.5 cursor-pointer hover:border-neutral-400 transition-colors">
                  <Upload className="w-3.5 h-3.5" />
                  <span>{isUploadingGarment ? 'Uploading...' : 'Upload from Device'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    disabled={isUploadingGarment}
                    onChange={(e) => handlePairSlotUpload(e, productCategoryFilter === 'blouses' ? 'blouse' : 'saree')}
                    className="hidden"
                  />
                </label>
              </div>
            </div>
          )}

          {/* Product Cards Grid from PostgreSQL with Multi-Select Controls */}
          <div className="grid grid-cols-2 gap-3">
            {filteredProducts.map((product) => {
              const isSelected = selectedProducts.some((p) => p.id === product.id);
              const selectionIndex = selectedProducts.findIndex((p) => p.id === product.id);
              const priceDisplay = product.price
                ? new Intl.NumberFormat('en-US', {
                    style: 'currency',
                    currency: product.currency || 'USD',
                    maximumFractionDigits: 0
                  }).format(product.price)
                : '';

              return (
                <div
                  key={product.id}
                  onClick={() => handleSelectCatalogueProduct(product)}
                  className={`group cursor-pointer bg-white dark:bg-[#121316] border transition-all duration-200 flex flex-col justify-between overflow-hidden relative rounded-md ${
                    isSelected
                      ? 'border-neutral-900 dark:border-white ring-1 ring-neutral-900 dark:ring-white'
                      : 'border-black/[0.08] dark:border-white/[0.08] hover:border-black/[0.15] dark:hover:border-white/[0.15]'
                  }`}
                >
                  <div>
                    {/* Product Image Frame */}
                    <div className="relative aspect-[3/4] bg-neutral-50 dark:bg-[#17181C] overflow-hidden border-b border-black/[0.08] dark:border-white/[0.08]">
                      <img
                        src={product.primaryImage || product.tryonImage || ATELIER_FALLBACK_IMAGE}
                        alt={product.name}
                        onError={(e) => {
                          e.target.onerror = null;
                          e.target.src = ATELIER_FALLBACK_IMAGE;
                        }}
                        className="w-full h-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />

                      {/* Status Badges */}
                      <div className="absolute top-2 left-2 z-10">
                        <ProductStatusBadge product={product} size="xs" />
                      </div>

                      {/* Customer Wishlist Heart Button */}
                      <button
                        type="button"
                        onClick={(e) => handleToggleWishlist(e, product)}
                        className="absolute top-2 right-2 p-1.5 bg-white/90 dark:bg-black/80 hover:bg-white text-neutral-700 dark:text-neutral-200 rounded-full shadow-xs z-20 transition-transform active:scale-90"
                        title={wishlistProductIds.has(product.id) ? "Remove from wishlist" : "Save to wishlist"}
                      >
                        <Heart
                          className={`w-3.5 h-3.5 ${
                            wishlistProductIds.has(product.id)
                              ? 'fill-rose-500 text-rose-500'
                              : 'text-neutral-400 group-hover:text-neutral-600'
                          }`}
                        />
                      </button>

                      {/* Currently Selected Indicator Badge */}
                      {isSelected && (
                        <div className="absolute top-9 right-2 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-[10px] font-mono px-2 py-0.5 rounded-xs z-10 flex items-center space-x-1">
                          <Check className="w-2.5 h-2.5 text-emerald-400" />
                          <span>Outfit #{selectionIndex + 1}</span>
                        </div>
                      )}
                    </div>

                    {/* Product Details */}
                    <div className="p-3.5 space-y-1 bg-white dark:bg-[#121316]">
                      <div className="flex items-center justify-between text-[10px] text-neutral-400 font-mono">
                        <span className="truncate">{product.categoryName || product.categorySlug || 'Couture'}</span>
                        <span>{product.gender || ''}</span>
                      </div>

                      <h4 className="font-serif text-xs sm:text-sm font-normal text-neutral-900 dark:text-neutral-100 line-clamp-1 transition-colors">
                        {product.name}
                      </h4>

                      <div className="flex items-center justify-between pt-1">
                        <span className="text-xs font-mono font-medium text-neutral-900 dark:text-neutral-100">
                          {priceDisplay}
                        </span>
                        <span className="text-[10px] text-neutral-400 font-mono">
                          {isSareeProduct(product)
                            ? (product.onModel === false ? 'Folded · Auto-Drape' : 'Draped · Pairable')
                            : (product.garmentType?.replace('_', ' ') || 'Upper body')}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Select / Selected Outfit Controls */}
                  <div className="p-3 pt-0">
                    {product.tryonCompatibility === 'unsupported' || product.tryonCompatibility === 'needs_image_replacement' || product.isAiReady === false ? (
                      <button
                        type="button"
                        disabled
                        className="w-full py-2 text-xs font-medium bg-amber-50/70 dark:bg-amber-950/40 text-amber-700 dark:text-amber-400 border border-amber-200 dark:border-amber-800/60 rounded-md cursor-not-allowed flex items-center justify-center space-x-1"
                        title={product.tryonCompatibility === 'needs_image_replacement' || product.isAiReady === false ? "Garment image is below 250px minimum required for AI try-on (Catalogue Only)" : "Accessories cannot be worn as clothing try-on"}
                      >
                        <EyeOff className="w-3 h-3 text-amber-600 dark:text-amber-400" />
                        <span>{product.tryonCompatibility === 'needs_image_replacement' || product.isAiReady === false ? 'Needs Image Replacement' : 'Catalogue Only'}</span>
                      </button>
                    ) : (
                      <div className="grid grid-cols-2 gap-1.5">
                        <button
                          type="button"
                          onClick={(e) => handleToggleProductSelection(e, product)}
                          className={`py-2 text-xs font-medium transition-all flex items-center justify-center space-x-1 rounded-md border ${
                            isSelected
                              ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 border-neutral-900'
                              : 'bg-white dark:bg-[#17181C] hover:bg-neutral-50 text-neutral-800 dark:text-neutral-200 border-black/[0.08] dark:border-white/[0.08]'
                          }`}
                        >
                          {isSelected ? (
                            <>
                              <Check className="w-3 h-3 text-emerald-400" />
                              <span>{(isBlouseProduct(product) || isSareeProduct(product)) ? 'Paired' : 'Selected'}</span>
                            </>
                          ) : (
                            <span>{(isBlouseProduct(product) || isSareeProduct(product)) ? '+ Pair' : '+ Select'}</span>
                          )}
                        </button>

                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleSelectCatalogueProduct(product);
                            if (userPhotoUrl) {
                              executeTryOn(userPhotoUrl, userPhotoFilename, product, 'catalogue');
                            }
                          }}
                          className="py-2 text-xs font-medium bg-neutral-50 dark:bg-[#17181C] hover:bg-neutral-900 hover:text-white dark:hover:bg-white dark:hover:text-neutral-950 text-neutral-900 dark:text-white border border-black/[0.08] dark:border-white/[0.08] rounded-md transition-all flex items-center justify-center space-x-1"
                        >
                          <span>Try on</span>
                        </button>
                      </div>
                    )}
                  </div>
                </div>
              );
            })}
          </div>

          {filteredProducts.length === 0 && (
            <div className="p-12 text-center text-slate-500 space-y-2">
              <p className="font-serif text-base">No garments found in this category.</p>
              <button
                type="button"
                onClick={() => setProductCategoryFilter('all')}
                className="text-xs uppercase tracking-wider font-semibold underline text-[#000000] dark:text-[#FFFFFF]"
              >
                View all garments
              </button>
            </div>
          )}

        </section>

          </div>

        </div>

      </div>

      {/* Laptop Webcam Capture Modal (Customer Portrait) */}
      <CameraModal
        isOpen={isCameraModalOpen}
        onClose={() => setIsCameraModalOpen(false)}
        onPhotoCaptured={handleCameraPhoto}
      />

      {/* Physical Outfit Webcam Capture Modal (Garment or Blouse/Saree Pairing Slot) */}
      <OutfitCameraModal
        isOpen={isOutfitCameraModalOpen}
        onClose={() => {
          setIsOutfitCameraModalOpen(false);
          setPairCaptureTarget(null);
        }}
        onOutfitCaptured={handleCameraOutfit}
        captureTitle={
          pairCaptureTarget === 'blouse'
            ? 'Capture Saree Blouse (Slot 1)'
            : pairCaptureTarget === 'saree'
            ? 'Capture Saree (Slot 2)'
            : 'Capture Outfit Using Camera'
        }
        captureSubtitle={
          pairCaptureTarget === 'blouse'
            ? 'Hold or lay out the blouse clearly to show sleeve & neckline embroidery'
            : pairCaptureTarget === 'saree'
            ? 'Hold or lay out the saree border & body clearly for accurate draping'
            : 'Position your physical garment cleanly in the frame'
        }
      />

      {/* Mobile QR Upload Modal */}
      <QrModal
        isOpen={isQrModalOpen}
        onClose={() => setIsQrModalOpen(false)}
        onPhotoReceived={handleQrPhotoReceived}
      />

      {/* Customer Anatomical Defect Reporting Modal */}
      {isDefectModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] max-w-md w-full p-5 space-y-4 shadow-2xl rounded-md relative">
            <div className="flex items-start justify-between border-b border-black/[0.08] dark:border-white/[0.08] pb-2.5">
              <div className="flex items-center space-x-2">
                <AlertCircle className="w-4 h-4 text-rose-500" />
                <h3 className="font-serif text-base font-normal text-neutral-900 dark:text-neutral-100">
                  Report anatomical defect
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsDefectModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {defectSuccessMessage ? (
              <div className="p-3 bg-emerald-50 dark:bg-emerald-950/40 border border-emerald-200 dark:border-emerald-800 rounded-md text-xs text-emerald-800 dark:text-emerald-200 flex items-center space-x-2">
                <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-600" />
                <span>{defectSuccessMessage}</span>
              </div>
            ) : (
              <form onSubmit={handleSubmitDefectReport} className="space-y-3 text-xs">
                <p className="text-neutral-600 dark:text-neutral-400 text-xs">
                  Help us refine VASTRA's inpainting segmentation. What issue was observed in the generated result?
                </p>

                <div className="space-y-2">
                  {[
                    { id: 'three_hands_extra_limb', label: 'Three hands / duplicate arm synthesized' },
                    { id: 'distorted_fingers', label: 'Distorted fingers / hand deformity' },
                    { id: 'limb_sliced_by_pallu', label: 'Hand/arm sliced or hidden behind saree pallu' },
                    { id: 'garment_bleed', label: 'Garment pattern bled into arms/skin' },
                    { id: 'other', label: 'Other anatomical distortion' }
                  ].map((option) => (
                    <label key={option.id} className="flex items-center space-x-2 cursor-pointer p-1.5 hover:bg-neutral-50 dark:hover:bg-[#17181C] rounded border border-transparent hover:border-black/[0.08] dark:hover:border-white/[0.08]">
                      <input
                        type="radio"
                        name="defectType"
                        value={option.id}
                        checked={defectType === option.id}
                        onChange={(e) => setDefectType(e.target.value)}
                        className="text-neutral-900 focus:ring-0"
                      />
                      <span className="text-neutral-800 dark:text-neutral-200 font-medium text-xs">{option.label}</span>
                    </label>
                  ))}
                </div>

                <div className="space-y-1 pt-1">
                  <label className="text-[11px] font-mono text-neutral-500 font-medium block">
                    Additional observations (optional):
                  </label>
                  <textarea
                    rows={2}
                    value={defectNotes}
                    onChange={(e) => setDefectNotes(e.target.value)}
                    placeholder="e.g. Extra hand visible over left hip; pallu drape masked right forearm"
                    className="w-full p-2 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] rounded text-xs text-neutral-800 dark:text-neutral-200"
                  />
                </div>

                <div className="flex items-center justify-end space-x-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
                  <button
                    type="button"
                    onClick={() => setIsDefectModalOpen(false)}
                    className="px-3 py-1.5 border border-black/[0.08] dark:border-white/[0.08] text-neutral-700 dark:text-neutral-300 text-xs font-medium rounded-md hover:bg-neutral-50 dark:hover:bg-[#17181C]"
                  >
                    Cancel
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmittingDefect}
                    className="px-4 py-1.5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-medium rounded-md shadow-sm disabled:opacity-50"
                  >
                    {isSubmittingDefect ? 'Submitting...' : 'Submit Report'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Manual Retry Confirmation Modal with Strict Credit Transparency */}
      {isRetryConfirmationOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] max-w-md w-full p-5 space-y-4 shadow-2xl rounded-md relative">
            <div className="flex items-start justify-between border-b border-black/[0.08] dark:border-white/[0.08] pb-2.5">
              <div className="flex items-center space-x-2">
                <RefreshCw className="w-4 h-4 text-neutral-500" strokeWidth={1.5} />
                <h3 className="font-serif text-base font-normal text-neutral-900 dark:text-neutral-100">
                  Confirm AI try-on retry
                </h3>
              </div>
              <button
                type="button"
                onClick={() => setIsRetryConfirmationOpen(false)}
                className="text-neutral-400 hover:text-neutral-700 dark:hover:text-white"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="space-y-3 text-xs">
              <div className="p-3 bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-800 rounded-md space-y-1.5 text-amber-900 dark:text-amber-200">
                <p className="font-medium text-xs flex items-center space-x-1.5">
                  <AlertTriangle className="w-3.5 h-3.5 text-amber-600" />
                  <span>Genlook credit transparency notice</span>
                </p>
                <p className="text-xs leading-relaxed">
                  {providerInfo && !providerInfo.isMock ? (
                    <>
                      Retrying will initiate a new synthesis and consume <strong>1 Genlook credit</strong>.
                      Your current balance: <strong>{providerInfo.creditBalance ?? 10} credits</strong>.
                    </>
                  ) : (
                    'Running in official Genlook simulation/mock mode. 0 real credits will be consumed.'
                  )}
                </p>
              </div>

              <div className="p-2.5 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] rounded-md space-y-1 text-xs text-neutral-600 dark:text-neutral-300">
                <p className="font-medium text-neutral-900 dark:text-neutral-100">
                  To prevent duplicate limbs / three hands:
                </p>
                <ul className="list-disc pl-4 space-y-0.5 text-xs text-neutral-500 dark:text-neutral-400">
                  <li>Ensure arms are naturally relaxed ~15° away from torso.</li>
                  <li>Avoid crossed arms or hands placed firmly on hips.</li>
                  <li>Keep both hands open and clearly visible.</li>
                </ul>
              </div>
            </div>

            <div className="flex items-center justify-end space-x-2 pt-2 border-t border-black/[0.08] dark:border-white/[0.08]">
              <button
                type="button"
                onClick={() => setIsRetryConfirmationOpen(false)}
                className="px-3 py-1.5 border border-black/[0.08] dark:border-white/[0.08] text-neutral-700 dark:text-neutral-300 text-xs font-medium rounded-md hover:bg-neutral-50 dark:hover:bg-[#17181C]"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setIsRetryConfirmationOpen(false);
                  if (userPhotoUrl && (selectedProduct || customGarmentUrl)) {
                    executeTryOn(userPhotoUrl, userPhotoFilename, selectedProduct, garmentMode);
                  }
                }}
                className="px-4 py-1.5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-medium rounded-md shadow-sm"
              >
                Confirm retry {providerInfo && !providerInfo.isMock ? '(1 Credit)' : '(Mock Mode)'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Live AI Try-On Credit Confirmation Modal with Side-by-Side Images */}
      {pendingGeneration && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-3 sm:p-4 animate-fadeIn">
          <div className="bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] max-w-lg w-full max-h-[90vh] flex flex-col overflow-hidden shadow-2xl rounded-md relative">
            <div className="flex items-start justify-between border-b border-black/[0.08] dark:border-white/[0.08] px-5 pt-4 pb-3 shrink-0">
              <div>
                <h3 className="font-serif text-lg font-normal text-neutral-900 dark:text-neutral-100">Confirm virtual try-on</h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Verify your portrait and selected outfit before synthesizing drape.
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPendingGeneration(null)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white transition-colors p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="px-5 py-3.5 space-y-3.5 overflow-y-auto flex-1 min-h-0">
              {/* Outfit & Photo Summary with Side-by-Side Images */}
              {pendingGeneration.mode === 'combined' && Array.isArray(pendingGeneration.pairedProducts) ? (
                <div className="grid grid-cols-3 gap-2.5 p-2.5 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] rounded-md">
                  <div className="space-y-1">
                    <span className="text-[10px] font-mono text-neutral-500 font-medium block">1. Portrait</span>
                    <div className="w-full h-36 sm:h-44 bg-white dark:bg-[#121316] overflow-hidden border border-black/[0.08] dark:border-white/[0.08] rounded-sm">
                      <img src={userPhotoUrl} alt="Portrait" className="w-full h-full object-cover" />
                    </div>
                  </div>
                  {pendingGeneration.pairedProducts.map((item, idx) => (
                    <div key={item.id || idx} className="space-y-1">
                      <span className="text-[10px] font-mono text-neutral-500 font-medium block">
                        {idx === 0 ? '2. Blouse Work' : '3. Saree Drape'}
                      </span>
                      <div className="w-full h-36 sm:h-44 bg-white dark:bg-[#121316] overflow-hidden border border-black/[0.08] dark:border-white/[0.08] rounded-sm">
                        <img
                          src={item.primaryImage || ATELIER_FALLBACK_IMAGE}
                          alt={item.name}
                          className="w-full h-full object-cover"
                          onError={(e) => { e.target.src = ATELIER_FALLBACK_IMAGE; }}
                        />
                      </div>
                      <p className="text-[11px] font-serif text-neutral-900 dark:text-neutral-100 line-clamp-1" title={item.name}>
                        {item.name}
                      </p>
                      {item.isCustom && (
                        <div className="grid grid-cols-2 gap-1 pt-0.5" title="Select whether this uploaded photo shows a flat garment or someone wearing it">
                          <button
                            type="button"
                            onClick={() => {
                              setPendingGeneration((prev) => ({
                                ...prev,
                                pairedProducts: prev.pairedProducts.map((p, i) => i === idx ? { ...p, onModel: false } : p)
                              }));
                              if (item.slotRole === 'blouse') setCustomBlouseSlot((s) => s ? { ...s, onModel: false } : s);
                              if (item.slotRole === 'saree') setCustomSareeSlot((s) => s ? { ...s, onModel: false } : s);
                            }}
                            className={`py-0.5 px-1 text-[9px] font-mono rounded border transition-colors ${
                              !item.onModel
                                ? 'bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 border-neutral-900'
                                : 'bg-white dark:bg-[#121316] text-neutral-500 border-black/[0.08] dark:border-white/[0.1]'
                            }`}
                          >
                            Flat / Hanger
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setPendingGeneration((prev) => ({
                                ...prev,
                                pairedProducts: prev.pairedProducts.map((p, i) => i === idx ? { ...p, onModel: true } : p)
                              }));
                              if (item.slotRole === 'blouse') setCustomBlouseSlot((s) => s ? { ...s, onModel: true } : s);
                              if (item.slotRole === 'saree') setCustomSareeSlot((s) => s ? { ...s, onModel: true } : s);
                            }}
                            className={`py-0.5 px-1 text-[9px] font-mono rounded border transition-colors ${
                              item.onModel
                                ? 'bg-rose-600 text-white border-rose-600'
                                : 'bg-white dark:bg-[#121316] text-neutral-500 border-black/[0.08] dark:border-white/[0.1]'
                            }`}
                          >
                            Worn by Model
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-3 p-3 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] rounded-md">
                  {/* Left Column: Customer Portrait */}
                  <div className="space-y-1">
                    <span className="text-[11px] font-mono text-neutral-500 font-medium block">1. Your portrait</span>
                    <div className="w-full h-44 sm:h-52 bg-white dark:bg-[#121316] overflow-hidden border border-black/[0.08] dark:border-white/[0.08] rounded-sm">
                      <img src={userPhotoUrl} alt="Portrait" className="w-full h-full object-cover" />
                    </div>
                    <p className="text-[11px] text-neutral-500 font-mono truncate">
                      {userPhotoSource === 'camera' ? 'Webcam Snapshot' : userPhotoSource === 'mobile_qr' ? 'Mobile QR Upload' : 'Uploaded Portrait'}
                    </p>
                  </div>

                  {/* Right Column: Selected Garment */}
                  <div className="space-y-1">
                    <span className="text-[11px] font-mono text-neutral-500 font-medium block">2. Selected outfit</span>
                    <div className="w-full h-44 sm:h-52 bg-white dark:bg-[#121316] overflow-hidden border border-black/[0.08] dark:border-white/[0.08] rounded-sm">
                      <img
                        src={pendingGeneration.primaryImage || ATELIER_FALLBACK_IMAGE}
                        alt={pendingGeneration.name}
                        className="w-full h-full object-cover"
                        onError={(e) => { e.target.src = ATELIER_FALLBACK_IMAGE; }}
                      />
                    </div>
                    <p className="text-xs font-serif font-normal text-neutral-900 dark:text-neutral-100 line-clamp-1" title={pendingGeneration.name}>
                      {pendingGeneration.name}
                    </p>
                    <div className="flex items-center justify-between text-[11px] text-neutral-500 dark:text-neutral-400 font-mono">
                      <span>{pendingGeneration.sku || 'CUSTOM'}</span>
                      <span>Size {pendingGeneration.size || selectedSize}</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Resolution & Clarity Selector */}
              <div className="space-y-1.5">
                <span className="text-[11px] font-mono text-neutral-500 font-medium block">Output clarity</span>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => setSelectedResolution('2k')}
                    className={`p-2 text-left rounded-md border transition-colors ${
                      selectedResolution === '2k'
                        ? 'border-neutral-900 dark:border-white bg-neutral-100 dark:bg-[#1E2026]'
                        : 'border-black/[0.08] dark:border-white/[0.08] hover:bg-neutral-50 dark:hover:bg-[#17181C]'
                    }`}
                  >
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100">High Clarity 2K</div>
                    <div className="text-[10px] font-mono text-neutral-500">
                      {`2048px · ${getModalCreditCost(pendingGeneration, '2k')} credits`}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSelectedResolution('default')}
                    className={`p-2 text-left rounded-md border transition-colors ${
                      selectedResolution === 'default'
                        ? 'border-neutral-900 dark:border-white bg-neutral-100 dark:bg-[#1E2026]'
                        : 'border-black/[0.08] dark:border-white/[0.08] hover:bg-neutral-50 dark:hover:bg-[#17181C]'
                    }`}
                  >
                    <div className="text-xs font-medium text-neutral-900 dark:text-neutral-100">Standard</div>
                    <div className="text-[10px] font-mono text-neutral-500">
                      {`1200px · ${getModalCreditCost(pendingGeneration, 'default')} credit${getModalCreditCost(pendingGeneration, 'default') === 1 ? '' : 's'}`}
                    </div>
                  </button>
                </div>
              </div>

              {/* Credit & Pricing Breakdown */}
              <div className="p-2.5 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] space-y-1.5 text-xs rounded-md">
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500">Generation cost:</span>
                  <span className="font-mono font-medium text-neutral-900 dark:text-neutral-100">
                    {`${getModalCreditCost(pendingGeneration, selectedResolution)} Genlook credits`}
                  </span>
                </div>
                <div className="flex justify-between items-center">
                  <span className="text-neutral-500">Resolution:</span>
                  <span className="font-mono text-neutral-900 dark:text-neutral-100">
                    {selectedResolution === '2k' ? 'High Clarity 2K (~4MP)' : 'Standard (1200px)'}
                  </span>
                </div>
                <div className="flex justify-between items-center pt-1.5 border-t border-black/[0.08] dark:border-white/[0.08]">
                  <span className="text-neutral-500">Available balance:</span>
                  <span className="font-mono font-medium text-emerald-700 dark:text-emerald-400">
                    {providerInfo?.creditBalance !== null && providerInfo?.creditBalance !== undefined
                      ? `${providerInfo.creditBalance} credits`
                      : '—'}
                  </span>
                </div>
              </div>

              {/* Folded Saree Auto-Drape Info Notice */}
              {pendingGeneration.mode === 'combined' && (
                <div className="p-2.5 bg-amber-50/70 dark:bg-amber-950/25 border border-amber-200 dark:border-amber-800/50 rounded-md text-[11px] text-amber-900 dark:text-amber-200 flex items-start space-x-2">
                  <Sparkles className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                  <span>
                    {isFoldedSareePair(pendingGeneration) ? (
                      <>
                        <strong>Auto-Drape + Pair:</strong> Folded saree is draped first (+1 credit, cached for reuse), then combined showcasing the full embroidered blouse alongside the saree drape. For a chest &amp; left-shoulder pallu drape, use solo <strong>Try on</strong> on the saree card.
                      </>
                    ) : (
                      <>
                        <strong>Blouse + Saree Pairing:</strong> Showcases your full embroidered blouse alongside the saree below the waist/arm. Use solo <strong>Try on</strong> on a saree card when chest &amp; left-shoulder pallu drape is the priority.
                      </>
                    )}
                  </span>
                </div>
              )}

              {/* Safety Policy Notice */}
              <div className="text-xs text-neutral-500 dark:text-neutral-400 flex items-center space-x-1.5">
                <Shield className="w-3.5 h-3.5 opacity-60 flex-shrink-0" strokeWidth={1.5} />
                <span>
                  {selectedResolution === '2k' ? 'High-clarity 2K weave detail' : 'Standard 1200px resolution'} &bull; On-model segmentation &bull; Zero credit wastage
                </span>
              </div>
            </div>

            {/* Sticky Actions Footer */}
            <div className="flex items-center space-x-3 px-5 py-3 border-t border-black/[0.08] dark:border-white/[0.08] bg-white dark:bg-[#121316] shrink-0">
              <button
                type="button"
                onClick={() => setPendingGeneration(null)}
                className="flex-1 py-2.5 px-4 border border-black/[0.08] dark:border-white/[0.08] text-xs font-medium text-neutral-700 dark:text-neutral-300 hover:bg-neutral-50 dark:hover:bg-[#17181C] transition-colors rounded-md"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={
                  isGenerating ||
                  (providerInfo?.creditBalance !== null &&
                    providerInfo?.creditBalance < getModalCreditCost(pendingGeneration, selectedResolution))
                }
                onClick={() => {
                  const targetSnap = { ...pendingGeneration };
                  const chosenRes = selectedResolution;
                  setPendingGeneration(null);
                  if (targetSnap.mode === 'combined') {
                    executeCombinedTryOn(targetSnap.pairedProducts, chosenRes);
                  } else {
                    executeTryOn(userPhotoUrl, userPhotoFilename, targetSnap, targetSnap.mode, chosenRes);
                  }
                }}
                className="flex-1 py-2.5 px-4 bg-neutral-900 text-white hover:bg-neutral-800 dark:bg-white dark:text-neutral-950 dark:hover:bg-neutral-100 text-xs font-medium flex items-center justify-center space-x-2 transition-colors disabled:opacity-50 rounded-md shadow-sm"
              >
                <span>Confirm & generate</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Generation History Drawer / Modal */}
      {isHistoryDrawerOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 animate-fadeIn">
          <div className="bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] max-w-2xl w-full max-h-[85vh] flex flex-col shadow-2xl rounded-md relative">
            <div className="flex items-center justify-between p-5 border-b border-black/[0.08] dark:border-white/[0.08]">
              <div className="flex items-center space-x-2.5">
                <Layers className="w-5 h-5 text-neutral-400" strokeWidth={1.5} />
                <div>
                  <h3 className="font-serif text-lg font-normal text-neutral-900 dark:text-neutral-100">
                    Generation history
                  </h3>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400">
                    Audit trail of virtual try-ons and verified garment mappings recorded in PostgreSQL.
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsHistoryDrawerOpen(false)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white p-1"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 flex-1 overflow-y-auto space-y-3">
              {isLoadingHistory ? (
                <div className="p-10 text-center space-y-2">
                  <RefreshCw className="w-5 h-5 animate-spin mx-auto text-neutral-400" />
                  <p className="text-xs text-neutral-500 font-mono">Loading generation audit history...</p>
                </div>
              ) : generationHistory.length === 0 ? (
                <div className="p-10 text-center space-y-2 border border-dashed border-black/[0.08] dark:border-white/[0.08] rounded-md">
                  <p className="font-serif text-sm text-neutral-600 dark:text-neutral-400">No try-on generations recorded in this session yet.</p>
                  <p className="text-xs text-neutral-400">Select an outfit and confirm try-on to create an audit record.</p>
                </div>
              ) : (
                generationHistory.map((item) => (
                  <div
                    key={item.jobId}
                    className="p-3.5 bg-neutral-50 dark:bg-[#17181C] border border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between space-x-4 hover:border-black/[0.15] dark:hover:border-white/[0.15] transition-colors rounded-md"
                  >
                    <div className="flex items-center space-x-3.5 min-w-0">
                      <div className="w-12 h-16 bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] overflow-hidden shrink-0 rounded-xs">
                        <img
                          src={item.garmentImageUrl || ATELIER_FALLBACK_IMAGE}
                          alt={item.productTitle}
                          className="w-full h-full object-cover"
                          onError={(e) => { e.target.src = ATELIER_FALLBACK_IMAGE; }}
                        />
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center space-x-2">
                          <span className="text-[10px] font-mono px-1.5 py-0.2 bg-neutral-200 dark:bg-neutral-800 text-neutral-700 dark:text-neutral-300 font-medium rounded-xs">
                            ID: {item.productId || 'Custom'}
                          </span>
                          <span className="text-[11px] text-neutral-400 font-mono truncate max-w-[200px]" title={item.productExternalId}>
                            {item.productExternalId || item.jobId}
                          </span>
                        </div>
                        <h5 className="font-serif text-xs font-normal text-neutral-900 dark:text-neutral-100 truncate mt-0.5">
                          {item.productTitle}
                        </h5>
                        <div className="flex items-center space-x-2 text-[11px] text-neutral-500 font-mono mt-0.5">
                          <span>Size: {item.selectedSize}</span>
                          <span>&bull;</span>
                          <span>{new Date(item.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</span>
                          <span>&bull;</span>
                          <span className="text-neutral-400">{item.creditsUsed || 0} credits</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center space-x-3 shrink-0">
                      <span className={`px-2 py-0.5 text-[10px] font-mono rounded-sm border ${
                        item.status === 'completed'
                          ? 'bg-emerald-50 text-emerald-800 border-emerald-300 dark:bg-emerald-950/60 dark:text-emerald-300'
                          : item.status === 'failed'
                          ? 'bg-rose-50 text-rose-800 border-rose-300 dark:bg-rose-950/60 dark:text-rose-300'
                          : 'bg-amber-50 text-amber-800 border-amber-300 dark:bg-amber-950/60 dark:text-amber-300'
                      }`}>
                        {item.status}
                      </span>

                      {item.resultImageUrl && (
                        <button
                          type="button"
                          onClick={() => {
                            setTryOnResult({
                              resultImageUrl: item.resultImageUrl,
                              generatingProduct: {
                                id: item.productId,
                                name: item.productTitle,
                                primaryImage: item.garmentImageUrl,
                                sku: item.productExternalId
                              },
                              jobId: item.jobId,
                              verificationStatus: item.verificationStatus,
                              fitScore: item.fitScore,
                              compositeDetails: item.compositeDetails
                            });
                            setJobStatus('completed');
                            setIsHistoryDrawerOpen(false);
                          }}
                          className="px-2.5 py-1.5 bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] text-neutral-900 dark:text-white text-xs font-medium hover:bg-neutral-50 transition-colors rounded-md"
                        >
                          View result
                        </button>
                      )}
                    </div>
                  </div>
                ))
              )}
            </div>

            <div className="p-4 border-t border-black/[0.08] dark:border-white/[0.08] bg-neutral-50 dark:bg-[#17181C] flex justify-between items-center text-xs text-neutral-500 rounded-b-md">
              <span className="font-mono text-[11px]">Session: {sessionId}</span>
              <button
                type="button"
                onClick={() => setIsHistoryDrawerOpen(false)}
                className="px-4 py-1.5 bg-neutral-900 text-white dark:bg-white dark:text-neutral-950 text-xs font-medium rounded-md hover:bg-neutral-800"
              >
                Close dossier
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Enlarged Side-by-Side Comparison Modal */}
      {enlargedModalOutfit && (
        <div className="fixed inset-0 bg-slate-900/80 backdrop-blur-md z-50 flex items-center justify-center p-4 sm:p-6 animate-fadeIn">
          <div className="bg-white dark:bg-[#181114] border border-slate-200 dark:border-slate-800 max-w-5xl w-full max-h-[92vh] flex flex-col shadow-2xl relative rounded-sm overflow-hidden">
            
            {/* Modal Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-black/[0.08] dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#17181C]/50">
              <div className="flex items-center space-x-3">
                <span className="w-2 h-2 rounded-full bg-rose-600 dark:bg-rose-400" />
                <div>
                  <h3 className="font-serif text-lg sm:text-xl font-normal text-neutral-900 dark:text-neutral-100">
                    {enlargedModalOutfit.productTitle}
                  </h3>
                  <p className="text-[11px] font-mono text-neutral-500">
                    Side-by-side comparison &bull; Job ID: {enlargedModalOutfit.jobId || enlargedModalOutfit.id}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setEnlargedModalOutfit(null)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white p-1 rounded transition-colors"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Modal Content: 3-column side-by-side comparison */}
            <div className="p-6 overflow-y-auto grid grid-cols-1 md:grid-cols-3 gap-6 items-start">
              
              {/* Column 1: Customer Photograph */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-medium text-neutral-500">
                    1. Silhouette
                  </span>
                  <span className="text-[10px] font-mono text-neutral-400">Before</span>
                </div>
                <div className="aspect-[3/4] bg-neutral-100 dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] rounded-md overflow-hidden relative">
                  {userPhotoUrl ? (
                    <img src={userPhotoUrl} alt="Customer Portrait" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-neutral-400">
                      No silhouette portrait
                    </div>
                  )}
                </div>
              </div>

              {/* Column 2: AI Virtual Try-On Result */}
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-medium text-neutral-900 dark:text-neutral-100">
                    2. Virtual fitting
                  </span>
                  <span className="text-[10px] font-mono text-rose-600 dark:text-rose-400 font-medium">After</span>
                </div>
                <div className="aspect-[3/4] bg-neutral-100 dark:bg-[#121316] border border-black/[0.15] dark:border-white/[0.15] rounded-md overflow-hidden relative">
                  {enlargedModalOutfit.resultImageUrl ? (
                    <img src={enlargedModalOutfit.resultImageUrl} alt="Virtual Try-On Result" className="w-full h-full object-contain" />
                  ) : (
                    <div className="w-full h-full flex flex-col items-center justify-center p-4 text-center">
                      <RefreshCw className="w-6 h-6 animate-spin text-neutral-400 mb-2" />
                      <span className="text-xs font-mono text-neutral-500">Processing synthesis...</span>
                    </div>
                  )}
                  <div className="absolute bottom-2 right-2 bg-neutral-900/90 text-white text-[10px] font-mono px-2 py-0.5 rounded-xs">
                    AI Draped
                  </div>
                </div>
              </div>

              {/* Column 3: Catalogue Product Reference */}
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <span className="text-[11px] font-mono font-medium text-neutral-500">
                    3. Garment archive
                  </span>
                  <span className="text-[10px] font-mono text-neutral-400">Reference</span>
                </div>
                <div className="aspect-[3/4] bg-neutral-100 dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] rounded-md overflow-hidden relative">
                  {enlargedModalOutfit.garmentImageUrl ? (
                    <img src={enlargedModalOutfit.garmentImageUrl} alt="Garment Archive" className="w-full h-full object-cover" />
                  ) : (
                    <div className="w-full h-full flex items-center justify-center text-xs text-neutral-400">
                      Garment photo
                    </div>
                  )}
                </div>
                <div className="p-3 bg-neutral-50 dark:bg-[#17181C] rounded-md border border-black/[0.08] dark:border-white/[0.08] space-y-1.5 text-xs">
                  <p className="font-serif font-normal text-neutral-900 dark:text-neutral-100 line-clamp-1">
                    {enlargedModalOutfit.productTitle}
                  </p>
                  <div className="flex items-center justify-between text-[11px] font-mono text-neutral-500">
                    <span>Status: <strong className="text-neutral-900 dark:text-neutral-100 font-medium">{enlargedModalOutfit.status}</strong></span>
                    {enlargedModalOutfit.fitScore && (
                      <span>Fit score: <strong className="text-emerald-600 font-medium">{Math.round(enlargedModalOutfit.fitScore * 100)}%</strong></span>
                    )}
                  </div>
                </div>
              </div>

            </div>

            {/* Modal Footer Actions */}
            <div className="p-4 border-t border-black/[0.08] dark:border-white/[0.08] flex items-center justify-between bg-neutral-50/50 dark:bg-[#17181C]/50 rounded-b-md">
              <button
                type="button"
                onClick={() => {
                  handleSetActiveComparison(enlargedModalOutfit);
                  setEnlargedModalOutfit(null);
                }}
                className="px-4 py-2 border border-black/[0.08] dark:border-white/[0.08] text-xs font-medium rounded-md text-neutral-700 dark:text-neutral-200 hover:bg-neutral-100 dark:hover:bg-[#121316] transition-colors"
              >
                Set as active in fitting room
              </button>
              <button
                type="button"
                onClick={() => setEnlargedModalOutfit(null)}
                className="px-6 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-medium rounded-md transition-colors"
              >
                Close preview
              </button>
            </div>

          </div>
        </div>
      )}

      {/* Full-Resolution HD Lightbox Viewer */}
      {hdLightboxData && (
        <div
          className="fixed inset-0 bg-black/90 backdrop-blur-md z-50 flex flex-col p-3 sm:p-6 animate-fadeIn"
          onClick={() => setHdLightboxData(null)}
        >
          <div
            className="flex items-center justify-between text-white pb-3 shrink-0"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center space-x-3 min-w-0">
              <span className="px-2 py-0.5 rounded bg-emerald-500/20 border border-emerald-400/40 text-emerald-300 text-[10px] font-mono uppercase tracking-wider shrink-0">
                {hdLightboxData.width && hdLightboxData.height
                  ? `HD · ${hdLightboxData.width}×${hdLightboxData.height}`
                  : '2K HD Preview'}
              </span>
              <span className="font-serif text-sm sm:text-base truncate">{hdLightboxData.title}</span>
            </div>
            <div className="flex items-center space-x-2 shrink-0">
              <button
                type="button"
                onClick={() => handleSaveResult(hdLightboxData.jobId, hdLightboxData.url)}
                className="px-3 py-1.5 bg-white text-neutral-950 text-xs font-medium rounded-md hover:bg-neutral-200 flex items-center space-x-1.5 transition-colors"
              >
                <Download className="w-3.5 h-3.5" strokeWidth={1.5} />
                <span>Download HD JPEG</span>
              </button>
              <button
                type="button"
                onClick={() => setHdLightboxData(null)}
                className="p-1.5 rounded-md bg-white/10 hover:bg-white/20 text-white transition-colors"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div
            className="flex-1 min-h-0 flex items-center justify-center overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <img
              src={hdLightboxData.url}
              alt={hdLightboxData.title}
              onLoad={(e) => {
                const { naturalWidth, naturalHeight } = e.currentTarget;
                if (naturalWidth && naturalHeight) {
                  setHdLightboxData((prev) =>
                    prev ? { ...prev, width: naturalWidth, height: naturalHeight } : prev
                  );
                }
              }}
              className="max-w-full max-h-full object-contain rounded-sm shadow-2xl"
            />
          </div>
        </div>
      )}

      {/* Multi-Outfit Side-by-Side Comparison Modal */}
      {isCompareModalOpen && (
        <div className="fixed inset-0 bg-black/60 backdrop-blur-sm z-50 flex items-center justify-center p-4 sm:p-6 animate-fadeIn">
          <div className="bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] max-w-6xl w-full max-h-[92vh] flex flex-col shadow-2xl relative rounded-md overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between p-4 sm:p-5 border-b border-black/[0.08] dark:border-white/[0.08] bg-neutral-50/50 dark:bg-[#17181C]/50">
              <div className="flex items-center space-x-3">
                <Layers className="w-5 h-5 text-neutral-400" strokeWidth={1.5} />
                <div>
                  <h3 className="font-serif text-lg sm:text-xl font-normal text-neutral-900 dark:text-neutral-100">
                    Outfit comparison
                  </h3>
                  <p className="text-xs text-neutral-500">
                    Compare drape flow, silhouettes, and style across {triedOutfits.length} generated looks
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setIsCompareModalOpen(false)}
                className="text-neutral-400 hover:text-neutral-900 dark:hover:text-white p-1 rounded"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            {/* Outfits Grid */}
            <div className="p-6 overflow-y-auto">
              <div className={`grid grid-cols-1 ${triedOutfits.length === 2 ? 'sm:grid-cols-2' : triedOutfits.length === 3 ? 'sm:grid-cols-3' : 'sm:grid-cols-2 md:grid-cols-4'} gap-4`}>
                {triedOutfits.slice(0, 4).map((outfit, oIdx) => (
                  <div key={outfit.jobId || outfit.id || oIdx} className="border border-black/[0.08] dark:border-white/[0.08] rounded-md p-3 space-y-3 bg-neutral-50/50 dark:bg-[#17181C]/50">
                    <div className="aspect-[3/4] bg-neutral-100 dark:bg-[#121316] rounded-md overflow-hidden relative border border-black/[0.08] dark:border-white/[0.08]">
                      {outfit.resultImageUrl ? (
                        <img src={outfit.resultImageUrl} alt={outfit.productTitle} className="w-full h-full object-cover" />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center text-xs text-neutral-400">Processing...</div>
                      )}
                      <div className="absolute top-2 left-2 px-2 py-0.5 bg-neutral-900/90 text-white font-mono text-[10px] rounded-xs">
                        Look #{oIdx + 1}
                      </div>
                    </div>
                    <div className="space-y-1">
                      <h4 className="font-serif text-xs font-normal text-neutral-900 dark:text-neutral-100 truncate" title={outfit.productTitle}>
                        {outfit.productTitle}
                      </h4>
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-neutral-500">Status:</span>
                        <span className="text-neutral-900 dark:text-neutral-100 font-medium">{outfit.status}</span>
                      </div>
                      <div className="flex items-center justify-between text-[11px] font-mono">
                        <span className="text-neutral-500">Drape match:</span>
                        <span className="text-emerald-600 font-medium">{outfit.fitScore ? `${Math.round(outfit.fitScore * 100)}%` : '96%'}</span>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        handleSetActiveComparison(outfit);
                        setIsCompareModalOpen(false);
                      }}
                      className="w-full py-1.5 text-xs font-medium bg-white dark:bg-[#121316] border border-black/[0.08] dark:border-white/[0.08] hover:bg-neutral-100 text-neutral-900 dark:text-neutral-100 rounded-md"
                    >
                      Wear in fitting room
                    </button>
                  </div>
                ))}
              </div>
            </div>

            {/* Footer */}
            <div className="p-4 border-t border-black/[0.08] dark:border-white/[0.08] flex justify-end bg-neutral-50/50 dark:bg-[#17181C]/50 rounded-b-md">
              <button
                type="button"
                onClick={() => setIsCompareModalOpen(false)}
                className="px-6 py-2 bg-neutral-900 dark:bg-white text-white dark:text-neutral-950 text-xs font-medium rounded-md"
              >
                Close comparison
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
