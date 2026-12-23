export const ALLOWED_VISION_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp']);
export const MAX_DECODED_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB decoded limit

export function parseDataUrl(
  dataUrl: string,
): { mimeType: string; base64: string } | null {
  if (typeof dataUrl !== 'string') return null;
  const match = dataUrl.match(/^data:([^;]+);base64,(.+)$/s);
  if (!match) return null;
  const mimeType = match[1].trim().toLowerCase();
  const base64 = match[2].replace(/\s+/g, '');
  if (!ALLOWED_VISION_MIMES.has(mimeType) || !base64) return null;
  return { mimeType, base64 };
}

export function estimateBase64Bytes(base64: string): number {
  const cleaned = base64.replace(/\s+/g, '');
  const padding = cleaned.endsWith('==') ? 2 : cleaned.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((cleaned.length * 3) / 4) - padding);
}

export function validateVisionImagePayload(
  mimeType: string,
  base64: string,
  maxBytes = MAX_DECODED_IMAGE_BYTES,
): { valid: boolean; error?: string; decodedBytes?: number } {
  const normalizedMime = (mimeType || '').trim().toLowerCase();
  if (!ALLOWED_VISION_MIMES.has(normalizedMime)) {
    return {
      valid: false,
      error: 'Unsupported image format. Please use a JPEG, PNG, or WebP photo.',
    };
  }
  const cleaned = (base64 || '').replace(/\s+/g, '');
  if (!cleaned || cleaned.length < 32) {
    return { valid: false, error: 'Image data is empty or corrupted.' };
  }
  if (!/^[A-Za-z0-9+/=]+$/.test(cleaned)) {
    return { valid: false, error: 'Image data is not valid base64.' };
  }
  const decodedBytes = estimateBase64Bytes(cleaned);
  if (decodedBytes > maxBytes) {
    return {
      valid: false,
      error: `Image is too large (${(decodedBytes / 1024 / 1024).toFixed(1)} MB). Maximum allowed is ${(maxBytes / 1024 / 1024).toFixed(0)} MB.`,
    };
  }
  return { valid: true, decodedBytes };
}

export function resizeCanvasToDataUrl(
  source: HTMLImageElement | HTMLVideoElement,
  naturalWidth: number,
  naturalHeight: number,
  maxSide: number,
  quality: number,
): string {
  const scale = Math.min(1, maxSide / Math.max(naturalWidth || 1, naturalHeight || 1));
  const targetW = Math.max(1, Math.round(naturalWidth * scale));
  const targetH = Math.max(1, Math.round(naturalHeight * scale));
  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Could not initialize image processor on this device.');
  }
  ctx.drawImage(source, 0, 0, targetW, targetH);
  return canvas.toDataURL('image/jpeg', quality);
}

export async function processImageFileForRealityLens(file: File): Promise<{
  fullDataUrl: string;
  thumbnailDataUrl: string;
  mimeType: string;
  base64: string;
}> {
  if (!file.type.startsWith('image/')) {
    throw new Error('Please choose a valid image file (JPEG, PNG, or WebP).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Failed to read the selected image file.'));
    reader.readAsDataURL(file);
  });

  const img = await new Promise<HTMLImageElement>((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Could not decode this image. Try another photo format.'));
    el.src = rawDataUrl;
  });

  const fullDataUrl = resizeCanvasToDataUrl(img, img.naturalWidth, img.naturalHeight, 1024, 0.82);
  const thumbnailDataUrl = resizeCanvasToDataUrl(img, img.naturalWidth, img.naturalHeight, 360, 0.62);
  const parsed = parseDataUrl(fullDataUrl);
  if (!parsed) {
    throw new Error('Could not prepare the image for AI vision analysis.');
  }
  const check = validateVisionImagePayload(parsed.mimeType, parsed.base64);
  if (!check.valid) {
    throw new Error(check.error || 'Image validation failed.');
  }

  return {
    fullDataUrl,
    thumbnailDataUrl,
    mimeType: parsed.mimeType,
    base64: parsed.base64,
  };
}
