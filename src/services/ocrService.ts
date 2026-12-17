import { createWorker } from 'tesseract.js';
import { validateImageFileFormat } from '../utils/receiptValidation';

export interface ImageTransformOptions {
  rotationDeg: 0 | 90 | 180 | 270;
  brightness: number; // -60 to 60
  contrast: number; // -60 to 60
  grayscale: boolean;
  crop?: {
    xPct: number; // 0..1
    yPct: number; // 0..1
    wPct: number; // 0.1..1
    hPct: number; // 0.1..1
  };
}

export const DEFAULT_TRANSFORM: ImageTransformOptions = {
  rotationDeg: 0,
  brightness: 0,
  contrast: 15,
  grayscale: false,
};

/**
 * Loads a File (JPG, PNG, HEIC, or PDF) into a clean PNG/JPEG Data URL.
 */
export async function loadReceiptFileAsDataUrl(file: File): Promise<string> {
  const check = validateImageFileFormat(file.name, file.type);
  if (!check.valid) {
    throw new Error(check.error || 'Unsupported receipt format.');
  }

  if (check.format === 'heic') {
    const heic2any = (await import('heic2any')).default;
    const converted = await heic2any({
      blob: file,
      toType: 'image/png',
      quality: 0.92,
    });
    const blob = Array.isArray(converted) ? converted[0] : converted;
    return blobToDataUrl(blob);
  }

  if (check.format === 'pdf') {
    const pdfjsLib = await import('pdfjs-dist');
    // Use unbundled worker via Vite URL or fallback inline disableWorker
    try {
      const workerModule = await import('pdfjs-dist/build/pdf.worker.mjs?url');
      pdfjsLib.GlobalWorkerOptions.workerSrc = workerModule.default;
    } catch {
      // Fallback: let pdfjs run in main thread if worker URL unavailable
    }

    const arrayBuffer = await file.arrayBuffer();
    const pdf = await pdfjsLib.getDocument({ data: arrayBuffer }).promise;
    const page = await pdf.getPage(1);
    const viewport = page.getViewport({ scale: 2.0 });
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable for PDF rendering.');
    await page.render({ canvasContext: ctx, viewport, canvas }).promise;
    return canvas.toDataURL('image/png');
  }

  return blobToDataUrl(file);
}

function blobToDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(new Error('Failed to read file bytes.'));
    reader.readAsDataURL(blob);
  });
}

/**
 * Applies rotation, cropping, brightness, contrast, and optional grayscale
 * onto a canvas and returns the enhanced PNG Data URL.
 */
export async function preprocessReceiptImage(
  sourceDataUrl: string,
  options: ImageTransformOptions
): Promise<string> {
  const img = await loadImageElement(sourceDataUrl);

  const crop = options.crop || { xPct: 0, yPct: 0, wPct: 1, hPct: 1 };
  const sx = Math.max(0, Math.round(img.width * crop.xPct));
  const sy = Math.max(0, Math.round(img.height * crop.yPct));
  const sw = Math.max(10, Math.round(img.width * crop.wPct));
  const sh = Math.max(10, Math.round(img.height * crop.hPct));

  const rotated90 = options.rotationDeg === 90 || options.rotationDeg === 270;
  const outW = rotated90 ? sh : sw;
  const outH = rotated90 ? sw : sh;

  const canvas = document.createElement('canvas');
  canvas.width = outW;
  canvas.height = outH;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas 2D context unavailable.');

  ctx.save();
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((options.rotationDeg * Math.PI) / 180);
  ctx.drawImage(img, sx, sy, sw, sh, -sw / 2, -sh / 2, sw, sh);
  ctx.restore();

  // Apply brightness/contrast/grayscale pixel adjustments
  if (options.brightness !== 0 || options.contrast !== 0 || options.grayscale) {
    const imgData = ctx.getImageData(0, 0, outW, outH);
    const data = imgData.data;
    const contrastFactor = (259 * (options.contrast + 255)) / (255 * (259 - options.contrast));
    const brightOffset = options.brightness * 2.55;

    for (let i = 0; i < data.length; i += 4) {
      let r = data[i];
      let g = data[i + 1];
      let b = data[i + 2];

      if (options.grayscale) {
        const lum = 0.299 * r + 0.587 * g + 0.114 * b;
        r = g = b = lum;
      }

      r = contrastFactor * (r - 128) + 128 + brightOffset;
      g = contrastFactor * (g - 128) + 128 + brightOffset;
      b = contrastFactor * (b - 128) + 128 + brightOffset;

      data[i] = Math.max(0, Math.min(255, r));
      data[i + 1] = Math.max(0, Math.min(255, g));
      data[i + 2] = Math.max(0, Math.min(255, b));
    }
    ctx.putImageData(imgData, 0, 0);
  }

  return canvas.toDataURL('image/png');
}

export function loadImageElement(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Unable to decode image data.'));
    img.src = src;
  });
}

/**
 * Runs local Tesseract.js OCR on a preprocessed receipt image Data URL.
 */
export async function runLocalOcr(
  imageDataUrl: string,
  onProgress?: (progressPct: number) => void
): Promise<{ text: string; confidence: number }> {
  const worker = await createWorker('eng', 1, {
    logger: (m) => {
      if (m.status === 'recognizing text' && typeof m.progress === 'number') {
        onProgress?.(Math.round(m.progress * 100));
      }
    },
  });

  try {
    const result = await worker.recognize(imageDataUrl);
    return {
      text: result.data.text || '',
      confidence: typeof result.data.confidence === 'number' ? result.data.confidence / 100 : 0.7,
    };
  } finally {
    await worker.terminate();
  }
}
