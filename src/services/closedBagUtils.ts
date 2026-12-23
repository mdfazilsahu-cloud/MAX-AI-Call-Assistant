import type { LanguageMode } from '../types/robot';
import type {
  ClosedBagContextId,
  ClosedBagEstimateRecord,
  ClosedBagEstimatedItem,
  ClosedBagPersistenceState,
  ClosedBagUncertainty,
  ClosedBagVisualRegion,
  ClosedBagZone,
  LostFoundQueryLanguage,
} from '../types/lostAndFound';

export const CLOSED_BAG_STORAGE_KEY = 'max_closed_bag_scanner_v1';
export const MAX_CLOSED_BAG_ESTIMATES = 12;

export const CLOSED_BAG_CONTEXTS: Array<{
  id: ClosedBagContextId;
  label: string;
  labelTa: string;
  labelTanglish: string;
}> = [
  { id: 'everyday', label: 'Everyday Bag', labelTa: 'தினசரி பை', labelTanglish: 'Daily Bag' },
  { id: 'office', label: 'Office / Work', labelTa: 'அலுவலகப் பை', labelTanglish: 'Office Bag' },
  { id: 'college', label: 'College / Study', labelTa: 'கல்லூரிப் பை', labelTanglish: 'College Bag' },
  { id: 'travel', label: 'Travel / Luggage', labelTa: 'பயணப் பை', labelTanglish: 'Travel Bag' },
  { id: 'gym', label: 'Gym / Sports', labelTa: 'ஜிம் பை', labelTanglish: 'Gym Bag' },
  { id: 'shopping', label: 'Shopping Tote', labelTa: 'ஷாப்பிங் பை', labelTanglish: 'Shopping Bag' },
];

const ZONE_DEFAULT_REGIONS: Record<ClosedBagZone, ClosedBagVisualRegion> = {
  top_pocket: { x: 50, y: 22, w: 28, h: 14 },
  front_pocket: { x: 50, y: 69, w: 32, h: 18 },
  main_upper: { x: 50, y: 38, w: 36, h: 18 },
  main_center: { x: 48, y: 54, w: 36, h: 20 },
  main_bottom: { x: 50, y: 80, w: 38, h: 14 },
  side_left: { x: 18, y: 62, w: 16, h: 22 },
  side_right: { x: 82, y: 62, w: 16, h: 22 },
};

const VALID_ZONES = new Set<ClosedBagZone>(Object.keys(ZONE_DEFAULT_REGIONS) as ClosedBagZone[]);
const VALID_CONTEXTS = new Set<ClosedBagContextId>(CLOSED_BAG_CONTEXTS.map((c) => c.id));
const VALID_SILHOUETTES = new Set<ClosedBagEstimatedItem['silhouetteType']>([
  'phone',
  'keys',
  'wallet',
  'charger',
  'laptop',
  'book',
  'bottle',
  'earbuds',
  'glasses',
  'pouch',
  'generic',
]);

export interface ClosedBagCopy {
  modeName: string;
  subtitle: string;
  bannerTitle: string;
  bannerBody: string;
  hardwareNote: string;
  simLabel: string;
  notRealXray: string;
  selectContext: string;
  scanCameraBtn: string;
  takePhotoBtn: string;
  uploadBtn: string;
  scanningLabel: string;
  emptyTitle: string;
  emptyBody: string;
  viewExternal: string;
  viewOverlay: string;
  viewXray: string;
  replaySweep: string;
  externalCuesTitle: string;
  estimatedItemsTitle: string;
  probabilityLabel: string;
  uncertaintyLabel: string;
  cueLabel: string;
  reasonLabel: string;
  zoneLabels: Record<ClosedBagZone, string>;
  uncertaintyLabels: Record<ClosedBagUncertainty, string>;
  historyTitle: string;
  clearAll: string;
  noHistory: string;
  readAloud: string;
  disclaimerShort: string;
  captureAnalyzeBtn: string;
  flipCamera: string;
  cancel: string;
}

export const CLOSED_BAG_COPY: Record<LostFoundQueryLanguage, ClosedBagCopy> = {
  english: {
    modeName: 'Closed Bag Scanner',
    subtitle: 'Experimental AI Estimation · External visual cues only · Not real X-ray hardware',
    bannerTitle: 'A normal phone camera cannot see through closed bags',
    bannerBody:
      'Smartphone RGB cameras only capture visible light reflecting off the outside of a bag. Genuine hidden-object detection requires dedicated sensing hardware such as X-ray, millimeter-wave, or ultrasonic scanners.',
    hardwareNote:
      'Results below are simulated AI estimates based purely on bag shape, outer pockets, straps, visible bulges, and context — never confirmed detections.',
    simLabel: 'SIMULATED AI ESTIMATION',
    notRealXray: 'NOT A REAL X-RAY',
    selectContext: 'Bag Usage Context (helps estimate)',
    scanCameraBtn: 'Scan Closed Bag',
    takePhotoBtn: 'Take Photo',
    uploadBtn: 'Upload Bag Photo',
    scanningLabel: 'Analyzing external bag cues & simulating probabilistic interior layout…',
    emptyTitle: 'Ready for Simulated Closed Bag Scan',
    emptyBody:
      'Take a photo or upload an image of a closed backpack, handbag, or suitcase. MAX will inspect only exterior cues (shape, pockets, bulges, material) and show clearly labeled AI estimates with probability and high uncertainty.',
    viewExternal: 'External Photo',
    viewOverlay: 'AI Overlay',
    viewXray: 'Simulated X-Ray',
    replaySweep: 'Scan Pulse',
    externalCuesTitle: 'Observed External Cues (Actually Visible)',
    estimatedItemsTitle: 'Possible Contents (AI Estimation Only)',
    probabilityLabel: 'Est. probability',
    uncertaintyLabel: 'Uncertainty',
    cueLabel: 'Exterior cue',
    reasonLabel: 'Why uncertain',
    zoneLabels: {
      top_pocket: 'Top Pocket',
      front_pocket: 'Front Pocket',
      main_upper: 'Upper Main Bay',
      main_center: 'Center Bay',
      main_bottom: 'Bottom Base',
      side_left: 'Left Side Pocket',
      side_right: 'Right Side Pocket',
    },
    uncertaintyLabels: {
      high: 'High',
      very_high: 'Very High',
      extreme: 'Extreme',
    },
    historyTitle: 'Estimation History',
    clearAll: 'Clear All',
    noHistory: 'Past closed-bag AI estimations will appear here.',
    readAloud: 'Speak summary',
    disclaimerShort: 'Simulated AI estimate — cannot confirm objects without sensing hardware.',
    captureAnalyzeBtn: 'Capture & Run AI Estimation',
    flipCamera: 'Flip Camera',
    cancel: 'Cancel',
  },
  tamil: {
    modeName: 'மூடிய பை ஸ்கேனர்',
    subtitle: 'பரிசோதனை AI கணிப்பு · வெளிப்புற குறிப்புகள் மட்டுமே · உண்மையான X-ray அல்ல',
    bannerTitle: 'சாதாரண போன் கேமராவால் மூடிய பையின் உள்ளே பார்க்க முடியாது',
    bannerBody:
      'ஸ்மார்ட்போன் கேமராக்கள் பையின் வெளிப்புற ஒளியை மட்டுமே பதிவு செய்யும். உண்மையில் உள்ளே மறைந்திருக்கும் பொருட்களைக் கண்டறிய X-ray, millimeter-wave அல்லது ultrasonic போன்ற சிறப்பு வன்பொருள் தேவை.',
    hardwareNote:
      'கீழே காட்டப்படும் முடிவுகள் பையின் வடிவம், வெளிப் பாக்கெட்டுகள், புடைப்புகள் மற்றும் பயன்பாட்டு சூழலின் அடிப்படையிலான உருவகப்படுத்தப்பட்ட AI கணிப்பு மட்டுமே — உறுதி செய்யப்பட்ட கண்டறிதல் அல்ல.',
    simLabel: 'உருவகப்படுத்தப்பட்ட AI கணிப்பு',
    notRealXray: 'உண்மையான X-RAY அல்ல',
    selectContext: 'பையின் பயன்பாடு (கணிப்புக்கு உதவும்)',
    scanCameraBtn: 'மூடிய பை ஸ்கேன்',
    takePhotoBtn: 'புகைப்படம் எடு',
    uploadBtn: 'பை படம் பதிவேற்று',
    scanningLabel: 'பையின் வெளிப்புற குறிப்புகளை ஆராய்ந்து AI கணிப்பை உருவாக்குகிறது…',
    emptyTitle: 'மூடிய பை AI கணிப்புக்கு தயார்',
    emptyBody:
      'மூடிய பை, பேக் அல்லது சூட்கேஸின் புகைப்படத்தை எடுங்கள் அல்லது பதிவேற்றுங்கள். வெளிப்புற குறிப்புகளின் அடிப்படையில் சாத்தியமான பொருட்கள், நிகழ்தகவு மற்றும் நிச்சயமற்ற தன்மையை MAX காண்பிக்கும்.',
    viewExternal: 'வெளிப்புற படம்',
    viewOverlay: 'AI மேலடுக்கு',
    viewXray: 'உருவக X-Ray',
    replaySweep: 'ஸ்கேன் அலை',
    externalCuesTitle: 'காணப்பட்ட வெளிப்புற குறிப்புகள்',
    estimatedItemsTitle: 'சாத்தியமான பொருட்கள் (AI கணிப்பு மட்டுமே)',
    probabilityLabel: 'கணித்த நிகழ்தகவு',
    uncertaintyLabel: 'நிச்சயமற்ற தன்மை',
    cueLabel: 'வெளிப்புற குறிப்பு',
    reasonLabel: 'ஏன் உறுதி இல்லை',
    zoneLabels: {
      top_pocket: 'மேல் பாக்கெட்',
      front_pocket: 'முன் பாக்கெட்',
      main_upper: 'உள் மேல் பகுதி',
      main_center: 'உள் நடுப்பகுதி',
      main_bottom: 'உள் அடிப்பகுதி',
      side_left: 'இடது பக்க பாக்கெட்',
      side_right: 'வலது பக்க பாக்கெட்',
    },
    uncertaintyLabels: {
      high: 'அதிகம்',
      very_high: 'மிக அதிகம்',
      extreme: 'தீவிரம்',
    },
    historyTitle: 'கணிப்பு வரலாறு',
    clearAll: 'அனைத்தும் நீக்கு',
    noHistory: 'முந்தைய மூடிய பை AI கணிப்புகள் இங்கே சேமிக்கப்படும்.',
    readAloud: 'வாசித்துக் காட்டு',
    disclaimerShort: 'AI கணிப்பு மட்டுமே — சிறப்பு சென்சார் இல்லாமல் உறுதிப்படுத்த முடியாது.',
    captureAnalyzeBtn: 'படம் எடுத்து AI கணிப்பு செய்',
    flipCamera: 'கேமரா மாற்று',
    cancel: 'ரத்து செய்',
  },
  tanglish: {
    modeName: 'Closed Bag Scanner',
    subtitle: 'Experimental AI Estimation · Outer cues mattum · Real X-ray illa',
    bannerTitle: 'Normal phone camera-ala closed bag ulla paarka mudiyadhu',
    bannerBody:
      'Phone camera bag oda veliya irukkura light-a mattum dhaan capture pannum. Unmaiya bag ulla hidden objects detect panna X-ray, millimeter-wave illana ultrasonic sensing hardware thevai.',
    hardwareNote:
      'Keela irukkura results bag shape, outer pockets, visible bulges, matrum context vechu panna simulated AI estimate mattum — confirmed detection illa.',
    simLabel: 'SIMULATED AI ESTIMATION',
    notRealXray: 'REAL X-RAY ILLA',
    selectContext: 'Bag Usage Context (estimate help pannum)',
    scanCameraBtn: 'Closed Bag Scan',
    takePhotoBtn: 'Photo Edu',
    uploadBtn: 'Bag Photo Upload',
    scanningLabel: 'Bag outer cues analyze panni simulated interior estimate ready panren…',
    emptyTitle: 'Simulated Closed Bag Scan-ku Ready',
    emptyBody:
      'Closed backpack, handbag, illana luggage photo edunga illa upload pannunga. Veliya theriyura cues vechu possible items, probability, and uncertainty-oda AI estimate MAX kaattum.',
    viewExternal: 'Outer Photo',
    viewOverlay: 'AI Overlay',
    viewXray: 'Simulated X-Ray',
    replaySweep: 'Scan Pulse',
    externalCuesTitle: 'Veliya Therinja Cues (Actually Visible)',
    estimatedItemsTitle: 'Possible Items (AI Estimation Mattum)',
    probabilityLabel: 'Est. probability',
    uncertaintyLabel: 'Uncertainty',
    cueLabel: 'Outer cue',
    reasonLabel: 'Yen confirm illa',
    zoneLabels: {
      top_pocket: 'Top Pocket',
      front_pocket: 'Front Pocket',
      main_upper: 'Upper Bay',
      main_center: 'Center Bay',
      main_bottom: 'Bottom Base',
      side_left: 'Left Side Pocket',
      side_right: 'Right Side Pocket',
    },
    uncertaintyLabels: {
      high: 'High',
      very_high: 'Romba High',
      extreme: 'Extreme',
    },
    historyTitle: 'Estimation History',
    clearAll: 'Clear All',
    noHistory: 'Pazhaya closed-bag AI estimates inga theriyum.',
    readAloud: 'Speak summary',
    disclaimerShort: 'Simulated AI estimate — hardware illama confirm panna mudiyadhu.',
    captureAnalyzeBtn: 'Capture & AI Estimate Pannu',
    flipCamera: 'Flip Camera',
    cancel: 'Cancel',
  },
};

export function resolveClosedBagLanguage(mode: LanguageMode): LostFoundQueryLanguage {
  if (mode === 'tamil') return 'tamil';
  if (mode === 'tanglish') return 'tanglish';
  return 'english';
}

export function normalizeClosedBagZone(raw: unknown): ClosedBagZone {
  const s = String(raw ?? '').toLowerCase().trim() as ClosedBagZone;
  return VALID_ZONES.has(s) ? s : 'main_center';
}

export function normalizeClosedBagUncertainty(
  raw: unknown,
  probability: number,
): ClosedBagUncertainty {
  const s = String(raw ?? '').toLowerCase().trim();
  if (s === 'extreme' || s === 'very_high' || s === 'high') return s;
  if (probability < 35) return 'extreme';
  if (probability < 58) return 'very_high';
  return 'high';
}

export function clampEstimatedProbability(raw: unknown): number {
  const n = Number(raw);
  if (!Number.isFinite(n)) return 35;
  // Cap at 85% so a normal RGB camera AI estimation never claims certainty (90-100%)
  return Math.max(5, Math.min(85, Math.round(n)));
}

export function normalizeClosedBagRegion(
  raw: unknown,
  zone: ClosedBagZone,
  index: number,
): ClosedBagVisualRegion {
  const base = ZONE_DEFAULT_REGIONS[zone];
  if (!raw || typeof raw !== 'object') {
    const jitterX = ((index % 3) - 1) * 14;
    const jitterY = index % 2 === 0 ? -4 : 5;
    return {
      x: Math.max(14, Math.min(86, base.x + jitterX)),
      y: Math.max(16, Math.min(86, base.y + jitterY)),
      w: base.w,
      h: base.h,
    };
  }
  const obj = raw as Record<string, unknown>;
  const x = Number(obj.x);
  const y = Number(obj.y);
  const w = Number(obj.w);
  const h = Number(obj.h);
  return {
    x: Number.isFinite(x) ? Math.max(14, Math.min(86, Math.round(x))) : base.x,
    y: Number.isFinite(y) ? Math.max(16, Math.min(86, Math.round(y))) : base.y,
    w: Number.isFinite(w) ? Math.max(12, Math.min(40, Math.round(w))) : base.w,
    h: Number.isFinite(h) ? Math.max(10, Math.min(30, Math.round(h))) : base.h,
  };
}

export function normalizeClosedBagEstimateResponse(
  raw: Record<string, unknown>,
  meta: {
    contextId: ClosedBagContextId;
    imageDataUrl: string;
    thumbnailDataUrl: string;
    language: LostFoundQueryLanguage;
    model: string;
  },
): ClosedBagEstimateRecord {
  const id = `cbag-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const copy = CLOSED_BAG_COPY[meta.language];
  const bagType =
    typeof raw.bagType === 'string' && raw.bagType.trim()
      ? raw.bagType.trim().slice(0, 60)
      : 'Closed Bag';
  const bagColorMaterial =
    typeof raw.bagColorMaterial === 'string' && raw.bagColorMaterial.trim()
      ? raw.bagColorMaterial.trim().slice(0, 80)
      : 'Opaque exterior material';

  const externalObservations = Array.isArray(raw.externalObservations)
    ? raw.externalObservations
        .filter((s): s is string => typeof s === 'string' && s.trim().length > 0)
        .map((s) => s.trim().slice(0, 180))
        .slice(0, 6)
    : ['Opaque closed bag exterior — interior cannot be viewed with a standard camera.'];

  const estimatedItems: ClosedBagEstimatedItem[] = Array.isArray(raw.estimatedItems)
    ? raw.estimatedItems
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const probability = clampEstimatedProbability(item.probability);
          const zone = normalizeClosedBagZone(item.zone);
          const uncertainty = normalizeClosedBagUncertainty(item.uncertainty, probability);
          const rawSil = String(item.silhouetteType ?? 'generic').toLowerCase().trim() as ClosedBagEstimatedItem['silhouetteType'];
          const silhouetteType = VALID_SILHOUETTES.has(rawSil) ? rawSil : 'generic';
          return {
            id: `${id}-est-${idx}`,
            name:
              typeof item.name === 'string' && item.name.trim()
                ? item.name.trim().slice(0, 56)
                : `Possible Item ${idx + 1}`,
            category:
              typeof item.category === 'string' && item.category.trim()
                ? item.category.trim().slice(0, 36)
                : 'Everyday',
            zone,
            probability,
            uncertainty,
            uncertaintyReason:
              typeof item.uncertaintyReason === 'string' && item.uncertaintyReason.trim()
                ? item.uncertaintyReason.trim().slice(0, 180)
                : 'Closed opaque surface blocks direct camera view; probability is estimated only.',
            externalCue:
              typeof item.externalCue === 'string' && item.externalCue.trim()
                ? item.externalCue.trim().slice(0, 160)
                : 'Inferred from typical bag compartment layout and usage context.',
            silhouetteType,
            region: normalizeClosedBagRegion(item.region, zone, idx),
          };
        })
        .sort((a, b) => b.probability - a.probability)
        .slice(0, 10)
    : [];

  const summary =
    typeof raw.summary === 'string' && raw.summary.trim()
      ? raw.summary.trim().slice(0, 300)
      : copy.disclaimerShort;

  return {
    id,
    scannedAt: new Date().toISOString(),
    bagType,
    bagColorMaterial,
    contextId: VALID_CONTEXTS.has(meta.contextId) ? meta.contextId : 'everyday',
    imageDataUrl: meta.imageDataUrl,
    thumbnailDataUrl: meta.thumbnailDataUrl,
    externalObservations,
    disclaimer: copy.bannerTitle + '. ' + copy.disclaimerShort,
    isRealXray: false,
    requiresHardwareForRealDetection: true,
    estimatedItems,
    summary,
    language: meta.language,
    model: meta.model,
  };
}

export function formatClosedBagSpeechSummary(
  record: ClosedBagEstimateRecord,
  language: LostFoundQueryLanguage,
): string {
  const topNames = record.estimatedItems
    .slice(0, 3)
    .map((it) => `${it.name} (${it.probability}%)`)
    .join(', ');

  if (language === 'tamil') {
    return topNames
      ? `கவனம்: இது உண்மையான X-ray அல்ல, சாதாரண போன் கேமராவால் மூடிய பையின் உள்ளே பார்க்க முடியாது. வெளிப்புற குறிப்புகளின்படி சாத்தியமான AI கணிப்புகள்: ${topNames}.`
      : 'சாதாரண போன் கேமராவால் மூடிய பையின் உள்ளே பார்க்க முடியாது. இந்த படத்தில் தெளிவான கணிப்பு எதுவும் கிடைக்கவில்லை.';
  }
  if (language === 'tanglish') {
    return topNames
      ? `Note: Idhu real X-ray illa, normal phone camera-ala closed bag ulla paarka mudiyadhu. Outer cues vechu simulated AI estimates: ${topNames}.`
      : 'Normal phone camera-ala closed bag ulla paarka mudiyadhu. Indha photo-la clear AI estimate kidaikkala.';
  }
  return topNames
    ? `Reminder: this is a simulated AI estimate, not a real X-ray. A normal phone camera cannot see through closed bags. Possible estimated items from exterior cues: ${topNames}.`
    : 'A normal phone camera cannot see through closed bags. No reliable exterior-cue estimate could be generated for this photo.';
}

export function createDefaultClosedBagState(): ClosedBagPersistenceState {
  return {
    version: 1,
    estimates: [],
    defaultContextId: 'everyday',
  };
}

export function normalizeLoadedClosedBagState(raw: unknown): ClosedBagPersistenceState {
  const fallback = createDefaultClosedBagState();
  if (!raw || typeof raw !== 'object') return fallback;
  const data = raw as Partial<ClosedBagPersistenceState>;

  const estimates: ClosedBagEstimateRecord[] = Array.isArray(data.estimates)
    ? data.estimates
        .filter(
          (r): r is ClosedBagEstimateRecord =>
            Boolean(
              r &&
                typeof r.id === 'string' &&
                typeof r.scannedAt === 'string' &&
                typeof r.imageDataUrl === 'string' &&
                Array.isArray(r.estimatedItems),
            ),
        )
        .map((r) => ({
          ...r,
          // Always enforce truthful simulation invariants on reload
          isRealXray: false as const,
          requiresHardwareForRealDetection: true as const,
          estimatedItems: r.estimatedItems.map((it) => ({
            ...it,
            probability: clampEstimatedProbability(it.probability),
          })),
        }))
        .slice(0, MAX_CLOSED_BAG_ESTIMATES)
    : [];

  return {
    version: 1,
    estimates,
    defaultContextId:
      data.defaultContextId && VALID_CONTEXTS.has(data.defaultContextId)
        ? data.defaultContextId
        : fallback.defaultContextId,
  };
}

const closedBagMemoryFallback = new Map<string, string>();

export function loadClosedBagState(): ClosedBagPersistenceState {
  let raw: string | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(CLOSED_BAG_STORAGE_KEY);
    }
  } catch {
    raw = null;
  }
  if (!raw) raw = closedBagMemoryFallback.get(CLOSED_BAG_STORAGE_KEY) ?? null;
  if (!raw) return createDefaultClosedBagState();
  try {
    return normalizeLoadedClosedBagState(JSON.parse(raw));
  } catch {
    return createDefaultClosedBagState();
  }
}

export function saveClosedBagState(state: ClosedBagPersistenceState): { ok: boolean } {
  const trimmed: ClosedBagPersistenceState = {
    version: 1,
    estimates: state.estimates.slice(0, MAX_CLOSED_BAG_ESTIMATES),
    defaultContextId: VALID_CONTEXTS.has(state.defaultContextId)
      ? state.defaultContextId
      : 'everyday',
  };
  const serialized = JSON.stringify(trimmed);
  closedBagMemoryFallback.set(CLOSED_BAG_STORAGE_KEY, serialized);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(CLOSED_BAG_STORAGE_KEY, serialized);
      return { ok: true };
    }
  } catch {
    try {
      const compact: ClosedBagPersistenceState = {
        ...trimmed,
        estimates: trimmed.estimates.slice(0, 5).map((e) => ({
          ...e,
          imageDataUrl: e.thumbnailDataUrl || e.imageDataUrl,
        })),
      };
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(CLOSED_BAG_STORAGE_KEY, JSON.stringify(compact));
        return { ok: true };
      }
    } catch {
      // Safe in-memory fallback already populated
    }
  }
  return { ok: false };
}
