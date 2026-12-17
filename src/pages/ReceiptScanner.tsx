import React, { useEffect, useRef, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  CheckCircle2,
  FilePlus2,
  FlaskConical,
  Loader2,
  Plus,
  RotateCw,
  Save,
  SlidersHorizontal,
  Trash2,
  Upload,
} from 'lucide-react';
import type { PrivacyPreferences, ReceiptItem, ReceiptRecord } from '../types/receipt';
import {
  DEFAULT_TRANSFORM,
  loadReceiptFileAsDataUrl,
  preprocessReceiptImage,
  type ImageTransformOptions,
} from '../services/ocrService';
import {
  generateFixtureReceiptPng,
  processReceiptImageWorkflow,
  RECEIPT_FIXTURE_PRESETS,
} from '../services/receiptService';
import { localVaultDb } from '../database/database';
import { validateReceiptMath } from '../utils/receiptValidation';
import { StatusText } from '../components/common/StatusText';

interface ReceiptScannerProps {
  preferences: PrivacyPreferences;
  geminiKeyConfigured: boolean;
  onSavedReceipt: (receiptId: string) => void;
}

interface QueuedImage {
  id: string;
  name: string;
  rawDataUrl: string;
  isTestFixture: boolean;
}

export const ReceiptScanner: React.FC<ReceiptScannerProps> = ({
  preferences,
  geminiKeyConfigured,
  onSavedReceipt,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  const [queue, setQueue] = useState<QueuedImage[]>([]);
  const [activeQueueId, setActiveQueueId] = useState<string | null>(null);
  const [transform, setTransform] = useState<ImageTransformOptions>({
    ...DEFAULT_TRANSFORM,
    crop: { xPct: 0, yPct: 0, wPct: 1, hPct: 1 },
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const [cameraOpen, setCameraOpen] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  const [processing, setProcessing] = useState(false);
  const [progressStage, setProgressStage] = useState('');
  const [progressPct, setProgressPct] = useState(0);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [reviewReceipt, setReviewReceipt] = useState<ReceiptRecord | null>(null);
  const [duplicateOfId, setDuplicateOfId] = useState<string | null>(null);
  const [extractionSource, setExtractionSource] = useState<'ai' | 'ocr' | null>(null);
  const [saving, setSaving] = useState(false);

  const activeItem = queue.find((q) => q.id === activeQueueId) || null;

  useEffect(() => {
    let cancelled = false;
    if (!activeItem) {
      setPreviewUrl(null);
      return;
    }
    preprocessReceiptImage(activeItem.rawDataUrl, transform)
      .then((url) => {
        if (!cancelled) setPreviewUrl(url);
      })
      .catch(() => {
        if (!cancelled) setPreviewUrl(activeItem.rawDataUrl);
      });
    return () => {
      cancelled = true;
    };
  }, [activeItem, transform]);

  useEffect(() => {
    return () => {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
      }
    };
  }, []);

  const handleFilesSelected = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setErrorMsg(null);
    const added: QueuedImage[] = [];

    for (const file of Array.from(files)) {
      try {
        const dataUrl = await loadReceiptFileAsDataUrl(file);
        added.push({
          id: `q_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          name: file.name,
          rawDataUrl: dataUrl,
          isTestFixture: false,
        });
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : `Failed to load ${file.name}.`);
      }
    }

    if (added.length > 0) {
      setQueue((prev) => [...prev, ...added]);
      setActiveQueueId(added[0].id);
      setReviewReceipt(null);
      setTransform({ ...DEFAULT_TRANSFORM, crop: { xPct: 0, yPct: 0, wPct: 1, hPct: 1 } });
    }
  };

  const handleLoadFixture = async (presetId: string) => {
    const preset = RECEIPT_FIXTURE_PRESETS.find((p) => p.id === presetId);
    if (!preset) return;
    setErrorMsg(null);
    const pngUrl = await generateFixtureReceiptPng(preset);
    const item: QueuedImage = {
      id: `fix_${Date.now()}`,
      name: `${preset.label}.png`,
      rawDataUrl: pngUrl,
      isTestFixture: true,
    };
    setQueue((prev) => [item, ...prev]);
    setActiveQueueId(item.id);
    setReviewReceipt(null);
    setTransform({ ...DEFAULT_TRANSFORM, crop: { xPct: 0, yPct: 0, wPct: 1, hPct: 1 } });
  };

  const startCamera = async () => {
    setCameraError(null);
    if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
      setCameraError('Camera API is unavailable in this browser. Upload a photo or PDF instead.');
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: 'environment' },
      });
      streamRef.current = stream;
      setCameraOpen(true);
      setTimeout(() => {
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
        }
      }, 50);
    } catch {
      setCameraError(
        'Camera permission denied or no camera hardware detected. You can upload an image or load a test fixture.'
      );
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraOpen(false);
  };

  const captureCameraFrame = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/png');
    const item: QueuedImage = {
      id: `cam_${Date.now()}`,
      name: `Camera Capture ${new Date().toLocaleTimeString()}.png`,
      rawDataUrl: dataUrl,
      isTestFixture: false,
    };
    setQueue((prev) => [item, ...prev]);
    setActiveQueueId(item.id);
    setReviewReceipt(null);
    stopCamera();
  };

  const handleProcessReceipt = async () => {
    if (!previewUrl || !activeItem) return;
    setProcessing(true);
    setErrorMsg(null);
    setProgressPct(5);
    setProgressStage('Initializing scanner pipeline');

    try {
      const result = await processReceiptImageWorkflow({
        preprocessedDataUrl: previewUrl,
        prefs: preferences,
        isTestFixture: activeItem.isTestFixture,
        onStage: (stage, pct) => {
          setProgressStage(stage);
          setProgressPct(pct);
        },
      });
      setReviewReceipt(result.receipt);
      setDuplicateOfId(result.duplicateOfId);
      setExtractionSource(result.extractionSource);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Receipt processing failed.');
    } finally {
      setProcessing(false);
    }
  };

  const updateItemField = (idx: number, patch: Partial<ReceiptItem>) => {
    if (!reviewReceipt) return;
    const nextItems = reviewReceipt.items.map((it, i) =>
      i === idx ? { ...it, ...patch, source: 'manual' as const } : it
    );
    const math = validateReceiptMath(nextItems, reviewReceipt.financials);
    setReviewReceipt({
      ...reviewReceipt,
      items: nextItems,
      validationPassed: math.passed,
      warnings: math.warnings,
    });
  };

  const handleAddLineItem = () => {
    if (!reviewReceipt) return;
    const nextItems: ReceiptItem[] = [
      ...reviewReceipt.items,
      {
        id: `manual_${Date.now()}`,
        name: 'New Item',
        quantity: 1,
        unitPrice: 0,
        lineTotal: 0,
        category: 'Merchandise',
        discount: 0,
        source: 'manual',
        confidence: 'high',
      },
    ];
    setReviewReceipt({ ...reviewReceipt, items: nextItems });
  };

  const handleRemoveLineItem = (idx: number) => {
    if (!reviewReceipt) return;
    const nextItems = reviewReceipt.items.filter((_, i) => i !== idx);
    const math = validateReceiptMath(nextItems, reviewReceipt.financials);
    setReviewReceipt({
      ...reviewReceipt,
      items: nextItems,
      validationPassed: math.passed,
      warnings: math.warnings,
    });
  };

  const handleSaveReceipt = async () => {
    if (!reviewReceipt) return;
    setSaving(true);
    setErrorMsg(null);
    try {
      const saved = await localVaultDb.saveReceipt(reviewReceipt);
      onSavedReceipt(saved.id);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Failed to save receipt.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-6">
      {/* Capture / Upload Toolbar */}
      <section className="rounded-xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-slate-100">
              Capture or Upload Receipt
            </h2>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Supports JPG, JPEG, PNG, HEIC, and PDF · Multi-image queue ·{' '}
              {preferences.geminiEnabled && !preferences.localOcrOnly && geminiKeyConfigured
                ? 'Gemini Vision + Local OCR active'
                : 'Local OCR & ZXing QR mode active (zero cloud transmission)'}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <input
              ref={fileInputRef}
              type="file"
              accept=".jpg,.jpeg,.png,.heic,.heif,.pdf,image/*,application/pdf"
              multiple
              className="hidden"
              onChange={(e) => void handleFilesSelected(e.target.files)}
            />
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800 whitespace-nowrap"
            >
              <Upload className="h-4 w-4" />
              Upload Receipt(s)
            </button>
            <button
              type="button"
              onClick={() => void (cameraOpen ? stopCamera() : startCamera())}
              className="inline-flex items-center gap-2 rounded-lg border border-slate-200 bg-white px-4 py-2 text-xs font-medium text-slate-700 hover:bg-slate-50 whitespace-nowrap dark:border-slate-700 dark:bg-slate-900 dark:text-slate-200 dark:hover:bg-slate-800"
            >
              <Camera className="h-4 w-4" />
              {cameraOpen ? 'Close Camera' : 'Use Camera'}
            </button>
          </div>
        </div>

        {/* Test Fixture Presets for Safe Evaluation */}
        <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-slate-100 pt-4 dark:border-slate-800">
          <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
            <FlaskConical className="h-3.5 w-3.5" />
            Test Receipt Fixtures:
          </span>
          {RECEIPT_FIXTURE_PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => void handleLoadFixture(preset.id)}
              className="rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200 dark:hover:bg-slate-700"
            >
              {preset.label}
            </button>
          ))}
        </div>

        {cameraError && (
          <div className="mt-4 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
            {cameraError}
          </div>
        )}

        {cameraOpen && (
          <div className="mt-4 space-y-3 rounded-lg border border-slate-200 p-4 dark:border-slate-800">
            <video ref={videoRef} autoPlay playsInline className="max-h-72 w-full rounded-lg bg-black object-contain" />
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={captureCameraFrame}
                className="rounded-lg bg-teal-700 px-4 py-2 text-xs font-semibold text-white hover:bg-teal-800"
              >
                Capture Photo
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-lg border border-slate-200 px-4 py-2 text-xs font-medium text-slate-700 dark:border-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
            </div>
          </div>
        )}

        {errorMsg && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-xs text-red-800 dark:border-red-900 dark:bg-red-950/40 dark:text-red-200"
          >
            {errorMsg}
          </div>
        )}
      </section>

      {/* Queue Selector when multiple images uploaded */}
      {queue.length > 0 && (
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Canvas Image Editor */}
          <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-6 lg:col-span-5 dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-slate-100">
                Image Enhancement &amp; Crop
              </h3>
              <button
                type="button"
                onClick={() =>
                  setTransform((t) => ({
                    ...t,
                    rotationDeg: (((t.rotationDeg + 90) % 360) as 0 | 90 | 180 | 270),
                  }))
                }
                className="inline-flex items-center gap-1.5 rounded-md border border-slate-200 px-2.5 py-1 text-xs font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-200 dark:hover:bg-slate-800"
              >
                <RotateCw className="h-3.5 w-3.5" />
                Rotate 90°
              </button>
            </div>

            {queue.length > 1 && (
              <div className="flex gap-2 overflow-x-auto pb-1">
                {queue.map((item) => (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveQueueId(item.id);
                      setReviewReceipt(null);
                    }}
                    className={`rounded-md px-2.5 py-1 text-xs font-medium whitespace-nowrap ${
                      item.id === activeQueueId
                        ? 'bg-teal-700 text-white'
                        : 'bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                    }`}
                  >
                    {item.name}
                  </button>
                ))}
              </div>
            )}

            <div className="flex min-h-72 items-center justify-center rounded-lg border border-slate-200 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-950">
              {previewUrl ? (
                <img
                  src={previewUrl}
                  alt="Receipt preview ready for OCR"
                  className="max-h-96 w-auto rounded object-contain"
                />
              ) : (
                <span className="text-xs text-slate-400">Select or upload a receipt image</span>
              )}
            </div>

            {/* Adjustment Sliders */}
            <div className="space-y-3 border-t border-slate-100 pt-3 text-xs dark:border-slate-800">
              <div className="flex items-center gap-2 font-medium text-slate-700 dark:text-slate-300">
                <SlidersHorizontal className="h-3.5 w-3.5" />
                Readability Controls
              </div>
              <div className="grid grid-cols-2 gap-3">
                <label className="block">
                  <span className="text-slate-500 dark:text-slate-400">
                    Brightness ({transform.brightness})
                  </span>
                  <input
                    type="range"
                    min={-50}
                    max={50}
                    value={transform.brightness}
                    onChange={(e) =>
                      setTransform((t) => ({ ...t, brightness: Number(e.target.value) }))
                    }
                    className="mt-1 w-full accent-teal-700"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500 dark:text-slate-400">
                    Contrast ({transform.contrast})
                  </span>
                  <input
                    type="range"
                    min={-50}
                    max={60}
                    value={transform.contrast}
                    onChange={(e) =>
                      setTransform((t) => ({ ...t, contrast: Number(e.target.value) }))
                    }
                    className="mt-1 w-full accent-teal-700"
                  />
                </label>
                <label className="block">
                  <span className="text-slate-500 dark:text-slate-400">
                    Crop Top ({Math.round((transform.crop?.yPct || 0) * 100)}%)
                  </span>
                  <input
                    type="range"
                    min={0}
                    max={40}
                    value={Math.round((transform.crop?.yPct || 0) * 100)}
                    onChange={(e) => {
                      const top = Number(e.target.value) / 100;
                      setTransform((t) => ({
                        ...t,
                        crop: {
                          xPct: t.crop?.xPct || 0,
                          yPct: top,
                          wPct: t.crop?.wPct || 1,
                          hPct: Math.max(0.2, 1 - top),
                        },
                      }));
                    }}
                    className="mt-1 w-full accent-teal-700"
                  />
                </label>
                <label className="flex items-center gap-2 pt-4">
                  <input
                    type="checkbox"
                    checked={transform.grayscale}
                    onChange={(e) =>
                      setTransform((t) => ({ ...t, grayscale: e.target.checked }))
                    }
                    className="h-4 w-4 accent-teal-700"
                  />
                  <span className="text-slate-700 dark:text-slate-300">Grayscale OCR boost</span>
                </label>
              </div>
            </div>

            <button
              type="button"
              disabled={processing || !previewUrl}
              onClick={() => void handleProcessReceipt()}
              className="flex w-full items-center justify-center gap-2 rounded-lg bg-teal-700 px-4 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
            >
              {processing ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  {progressStage} ({progressPct}%)
                </>
              ) : (
                <>
                  <FilePlus2 className="h-4 w-4" />
                  Process Receipt (OCR, QR &amp; Extraction)
                </>
              )}
            </button>
          </section>

          {/* Right: Structured Extraction Review */}
          <section className="rounded-xl border border-slate-200 bg-white p-6 lg:col-span-7 dark:border-slate-800 dark:bg-slate-900">
            {!reviewReceipt ? (
              <div className="flex h-full min-h-80 flex-col items-center justify-center text-center">
                <p className="font-display text-base font-medium text-slate-800 dark:text-slate-200">
                  Ready to extract receipt data
                </p>
                <p className="mt-1 max-w-sm text-xs text-slate-500 dark:text-slate-400">
                  Adjust rotation or contrast if needed, then click Process Receipt to run local OCR,
                  ZXing QR decoding, and structured field extraction.
                </p>
              </div>
            ) : (
              <div className="space-y-5">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 pb-4 dark:border-slate-800">
                  <div>
                    <h3 className="font-display text-base font-semibold text-slate-900 dark:text-slate-100">
                      Review Extracted Receipt
                    </h3>
                    <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                      Source: {extractionSource === 'ai' ? 'Gemini Vision + OCR' : 'Local OCR'} ·{' '}
                      {reviewReceipt.qrRawText ? 'QR decoded' : 'No QR detected'}
                    </p>
                  </div>
                  <StatusText
                    tone={reviewReceipt.validationPassed ? 'success' : 'warning'}
                    label={
                      reviewReceipt.validationPassed
                        ? 'Math Verified'
                        : 'Review Warnings'
                    }
                  />
                </div>

                {(duplicateOfId || reviewReceipt.warnings.length > 0) && (
                  <div className="space-y-1 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 dark:border-amber-900 dark:bg-amber-950/40 dark:text-amber-200">
                    <div className="flex items-center gap-1.5 font-semibold">
                      <AlertTriangle className="h-3.5 w-3.5 shrink-0" />
                      Validation Notices
                    </div>
                    {duplicateOfId && (
                      <p>Duplicate detection flagged matching local record ({duplicateOfId}).</p>
                    )}
                    {reviewReceipt.warnings.map((w, i) => (
                      <p key={i}>{w}</p>
                    ))}
                  </div>
                )}

                {/* Merchant & Transaction Editable Grid */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <label className="block text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Merchant Name
                    </span>
                    <input
                      type="text"
                      value={reviewReceipt.merchant.name}
                      onChange={(e) =>
                        setReviewReceipt({
                          ...reviewReceipt,
                          merchant: { ...reviewReceipt.merchant, name: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Merchant Category
                    </span>
                    <input
                      type="text"
                      value={reviewReceipt.merchant.category}
                      onChange={(e) =>
                        setReviewReceipt({
                          ...reviewReceipt,
                          merchant: { ...reviewReceipt.merchant, category: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Transaction Date
                    </span>
                    <input
                      type="text"
                      value={reviewReceipt.transaction.date}
                      placeholder="YYYY-MM-DD"
                      onChange={(e) =>
                        setReviewReceipt({
                          ...reviewReceipt,
                          transaction: { ...reviewReceipt.transaction, date: e.target.value },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                  <label className="block text-xs">
                    <span className="font-medium text-slate-700 dark:text-slate-300">
                      Receipt Number
                    </span>
                    <input
                      type="text"
                      value={reviewReceipt.transaction.receiptNumber}
                      onChange={(e) =>
                        setReviewReceipt({
                          ...reviewReceipt,
                          transaction: {
                            ...reviewReceipt.transaction,
                            receiptNumber: e.target.value,
                          },
                        })
                      }
                      className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-3 py-2 font-mono text-sm text-slate-900 dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                    />
                  </label>
                </div>

                {/* Line Items */}
                <div>
                  <div className="flex items-center justify-between pb-2">
                    <h4 className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Extracted Line Items ({reviewReceipt.items.length})
                    </h4>
                    <button
                      type="button"
                      onClick={handleAddLineItem}
                      className="inline-flex items-center gap-1 text-xs font-medium text-teal-700 hover:text-teal-800 dark:text-teal-400"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Add line item
                    </button>
                  </div>
                  <div className="overflow-x-auto rounded-lg border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                        <tr>
                          <th className="px-3 py-2 font-medium">Item</th>
                          <th className="px-2 py-2 font-medium">Qty</th>
                          <th className="px-2 py-2 font-medium">Line Total</th>
                          <th className="px-2 py-2 font-medium">Category</th>
                          <th className="px-2 py-2 text-right font-medium">Remove</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                        {reviewReceipt.items.map((item, idx) => (
                          <tr key={item.id}>
                            <td className="px-3 py-1.5">
                              <input
                                type="text"
                                aria-label={`Item ${idx + 1} name`}
                                value={item.name}
                                onChange={(e) => updateItemField(idx, { name: e.target.value })}
                                className="w-full rounded border border-transparent bg-transparent px-1 py-0.5 text-slate-900 focus:border-slate-300 dark:text-slate-100"
                              />
                            </td>
                            <td className="px-2 py-1.5 w-16">
                              <input
                                type="number"
                                aria-label={`Item ${idx + 1} quantity`}
                                value={item.quantity}
                                onChange={(e) =>
                                  updateItemField(idx, { quantity: Number(e.target.value) })
                                }
                                className="w-14 rounded border border-transparent bg-transparent px-1 py-0.5 font-mono text-slate-900 tabular-nums focus:border-slate-300 dark:text-slate-100"
                              />
                            </td>
                            <td className="px-2 py-1.5 w-24">
                              <input
                                type="number"
                                step="0.01"
                                aria-label={`Item ${idx + 1} total`}
                                value={item.lineTotal}
                                onChange={(e) =>
                                  updateItemField(idx, { lineTotal: Number(e.target.value) })
                                }
                                className="w-20 rounded border border-transparent bg-transparent px-1 py-0.5 font-mono text-slate-900 tabular-nums focus:border-slate-300 dark:text-slate-100"
                              />
                            </td>
                            <td className="px-2 py-1.5">
                              <span className="text-slate-600 dark:text-slate-400">
                                {item.category}
                              </span>
                            </td>
                            <td className="px-2 py-1.5 text-right">
                              <button
                                type="button"
                                aria-label={`Remove item ${item.name}`}
                                onClick={() => handleRemoveLineItem(idx)}
                                className="rounded p-1 text-slate-400 hover:text-red-600"
                              >
                                <Trash2 className="h-3.5 w-3.5" />
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Financials */}
                <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
                  {(['subtotal', 'tax', 'discount', 'tip', 'total'] as const).map((field) => (
                    <label key={field} className="block text-xs">
                      <span className="capitalize font-medium text-slate-700 dark:text-slate-300">
                        {field}
                      </span>
                      <input
                        type="number"
                        step="0.01"
                        value={reviewReceipt.financials[field]}
                        onChange={(e) => {
                          const nextFin = {
                            ...reviewReceipt.financials,
                            [field]: Number(e.target.value),
                          };
                          const math = validateReceiptMath(reviewReceipt.items, nextFin);
                          setReviewReceipt({
                            ...reviewReceipt,
                            financials: nextFin,
                            validationPassed: math.passed,
                            warnings: math.warnings,
                          });
                        }}
                        className="mt-1 w-full rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 font-mono text-sm text-slate-900 tabular-nums dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
                      />
                    </label>
                  ))}
                </div>

                {/* Discovered Survey Invitation */}
                {reviewReceipt.survey && (
                  <div className="rounded-lg border border-teal-200 bg-teal-50/70 p-4 text-xs dark:border-teal-900 dark:bg-teal-950/30">
                    <div className="flex items-center justify-between">
                      <span className="inline-flex items-center gap-1.5 font-semibold text-teal-900 dark:text-teal-200">
                        <CheckCircle2 className="h-4 w-4" />
                        Survey Invitation Discovered
                      </span>
                      <span className="font-mono text-teal-800 dark:text-teal-300">
                        {reviewReceipt.survey.source.toUpperCase()} · {reviewReceipt.survey.confidence}
                      </span>
                    </div>
                    <p className="mt-1.5 text-slate-700 dark:text-slate-300">
                      Provider: {reviewReceipt.survey.providerName} · Domain:{' '}
                      {reviewReceipt.survey.destinationDomain || 'N/A'}
                    </p>
                    {reviewReceipt.survey.accessCode && (
                      <p className="mt-1 font-mono text-slate-800 dark:text-slate-200">
                        Access Code: {reviewReceipt.survey.accessCode}
                      </p>
                    )}
                    {reviewReceipt.survey.advertisedIncentive && (
                      <p className="mt-1 text-slate-700 dark:text-slate-300">
                        Advertised Incentive: {reviewReceipt.survey.advertisedIncentive}
                      </p>
                    )}
                  </div>
                )}

                <div className="flex items-center justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleSaveReceipt()}
                    className="inline-flex items-center gap-2 rounded-lg bg-teal-700 px-5 py-2.5 text-sm font-semibold text-white hover:bg-teal-800 disabled:opacity-50"
                  >
                    {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                    Save Receipt to Local Vault
                  </button>
                </div>
              </div>
            )}
          </section>
        </div>
      )}
    </div>
  );
};
