import type { CompressedImage } from '../types';
import { convertHeicOnServer } from '../api/client';
import { formatError } from './errors';

const MAX_DIMENSION = 1600;
const JPEG_QUALITY = 0.85;

function isHeicFile(file: File): boolean {
  const lower = file.name.toLowerCase();
  return (
    lower.endsWith('.heic') ||
    lower.endsWith('.heif') ||
    file.type === 'image/heic' ||
    file.type === 'image/heif'
  );
}

function loadImage(url: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('Failed to decode image in browser'));
    img.src = url;
  });
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = typeof reader.result === 'string' ? reader.result : '';
      const idx = result.indexOf(',');
      resolve(idx !== -1 ? result.slice(idx + 1) : result);
    };
    reader.onerror = () => reject(new Error('Failed to read image bytes'));
    reader.readAsDataURL(blob);
  });
}

async function renderBlobToCompressedJpeg(
  blob: Blob,
  filename: string,
): Promise<CompressedImage> {
  const objectUrl = URL.createObjectURL(blob);
  try {
    const img = await loadImage(objectUrl);
    const scale = Math.min(1, MAX_DIMENSION / Math.max(img.width, img.height));
    const targetW = Math.max(1, Math.round(img.width * scale));
    const targetH = Math.max(1, Math.round(img.height * scale));

    const canvas = document.createElement('canvas');
    canvas.width = targetW;
    canvas.height = targetH;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');

    ctx.drawImage(img, 0, 0, targetW, targetH);
    const dataUrl = canvas.toDataURL('image/jpeg', JPEG_QUALITY);
    const base64 = dataUrl.split(',')[1] ?? '';

    return {
      id: crypto.randomUUID(),
      filename,
      mimeType: 'image/jpeg',
      base64,
      previewUrl: dataUrl,
    };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

async function decodeHeicWithFallback(file: File): Promise<CompressedImage> {
  // Tier 1: Native browser HEIC decode (works on Safari)
  try {
    return await renderBlobToCompressedJpeg(file, file.name);
  } catch {
    // proceed to Tier 2
  }

  // Tier 2: Client-side heic2any decoder (works for standard HEIC profiles)
  try {
    const heic2anyModule = await import('heic2any');
    const heic2any = heic2anyModule.default;
    const converted = await heic2any({
      blob: file,
      toType: 'image/jpeg',
      quality: 0.9,
    });
    const jpegBlob = Array.isArray(converted) ? converted[0] : converted;
    return await renderBlobToCompressedJpeg(jpegBlob, file.name);
  } catch {
    // proceed to Tier 3 (many iPhone 15/16 HEIC files fail in heic2any with {code, message})
  }

  // Tier 3: Server-side native converter (`sips` / `heif-convert` / `magick`)
  const rawBase64 = await blobToBase64(file);
  try {
    const serverConverted = await convertHeicOnServer(rawBase64);
    if (serverConverted.converted && serverConverted.base64) {
      return {
        id: crypto.randomUUID(),
        filename: file.name,
        mimeType: 'image/jpeg',
        base64: serverConverted.base64,
        previewUrl: `data:image/jpeg;base64,${serverConverted.base64}`,
      };
    }
  } catch {
    // proceed to Tier 4
  }

  // Tier 4: Send raw image/heic bytes (Gemini Vision accepts HEIC directly)
  return {
    id: crypto.randomUUID(),
    filename: file.name,
    mimeType: 'image/heic',
    base64: rawBase64,
    previewUrl: '',
  };
}

/**
 * Converts HEIC (with multi-tier native/client/server fallback) and resizes any
 * uploaded photo to <=1600px JPEG for fast parallel extraction.
 */
export async function compressImageFile(file: File): Promise<CompressedImage> {
  try {
    if (isHeicFile(file)) {
      return await decodeHeicWithFallback(file);
    }
    return await renderBlobToCompressedJpeg(file, file.name);
  } catch (err) {
    throw new Error(`Could not prepare "${file.name}": ${formatError(err)}`);
  }
}
