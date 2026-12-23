import type { LanguageMode } from '../types/robot';
import type {
  ClosedBagContextId,
  ClosedBagEstimateRecord,
  LostFoundQueryLanguage,
  LostFoundScanRecord,
  ScanEnvironmentId,
} from '../types/lostAndFound';
import { getEnvironmentOption, normalizeLostFoundScanResponse } from './lostAndFoundUtils';
import { normalizeClosedBagEstimateResponse } from './closedBagUtils';

export interface ScanRoomParams {
  mimeType: string;
  imageBase64: string;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  roomLabel: string;
  environmentType?: ScanEnvironmentId;
  languageMode: LanguageMode;
  forceRetry?: boolean;
}

export async function scanRoomWithGeminiVision(
  params: ScanRoomParams,
): Promise<LostFoundScanRecord> {
  const envOption = params.environmentType ? getEnvironmentOption(params.environmentType) : null;
  const res = await fetch('/api/lost-found/scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mimeType: params.mimeType,
      imageBase64: params.imageBase64,
      roomLabel: params.roomLabel,
      environmentType: params.environmentType,
      environmentLabel: envOption?.label,
      languageMode: params.languageMode,
      forceRetry: Boolean(params.forceRetry),
    }),
  });

  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !data || !data.scan || typeof data.scan !== 'object') {
    const errText =
      data && typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : res.status === 429
          ? 'Gemini Vision quota is temporarily exhausted. Please wait and retry.'
          : `Place scan failed (HTTP ${res.status}).`;
    throw new Error(errText);
  }

  return normalizeLostFoundScanResponse(data.scan as Record<string, unknown>, {
    roomLabel: params.roomLabel,
    environmentType: params.environmentType,
    imageDataUrl: params.imageDataUrl,
    thumbnailDataUrl: params.thumbnailDataUrl,
    model: typeof data.model === 'string' ? data.model : 'gemini-vision',
  });
}

export interface ScanClosedBagParams {
  mimeType: string;
  imageBase64: string;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  contextId: ClosedBagContextId;
  language: LostFoundQueryLanguage;
  forceRetry?: boolean;
}

export async function scanClosedBagWithGeminiVision(
  params: ScanClosedBagParams,
): Promise<ClosedBagEstimateRecord> {
  const res = await fetch('/api/lost-found/closed-bag-scan', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      mimeType: params.mimeType,
      imageBase64: params.imageBase64,
      contextId: params.contextId,
      language: params.language,
      forceRetry: Boolean(params.forceRetry),
    }),
  });

  const data = (await res.json().catch(() => null)) as Record<string, unknown> | null;
  if (!res.ok || !data || !data.estimate || typeof data.estimate !== 'object') {
    const errText =
      data && typeof data.error === 'string' && data.error.trim()
        ? data.error.trim()
        : res.status === 429
          ? 'Gemini Vision quota is temporarily exhausted. Please wait and retry.'
          : `Closed bag AI estimation failed (HTTP ${res.status}).`;
    throw new Error(errText);
  }

  return normalizeClosedBagEstimateResponse(data.estimate as Record<string, unknown>, {
    contextId: params.contextId,
    imageDataUrl: params.imageDataUrl,
    thumbnailDataUrl: params.thumbnailDataUrl,
    language: params.language,
    model: typeof data.model === 'string' ? data.model : 'gemini-vision',
  });
}
