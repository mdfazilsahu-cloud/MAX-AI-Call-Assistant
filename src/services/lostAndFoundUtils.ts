import type { LanguageMode } from '../types/robot';
import type {
  BagEssentialCheckItem,
  BagInteriorScanMeta,
  BoundingBox,
  DetectedPersonalObject,
  LostFoundConfidence,
  LostFoundMatchItem,
  LostFoundPersistenceState,
  LostFoundQueryLanguage,
  LostFoundScanRecord,
  LostFoundSearchResult,
  ScanEnvironmentId,
  ScanEnvironmentOption,
  UnrecognizedBagItem,
} from '../types/lostAndFound';

export const LOST_FOUND_STORAGE_KEY = 'max_lost_found_vision_v1';
export const MAX_LOST_FOUND_SCANS = 18;

export const SCAN_ENVIRONMENTS: ScanEnvironmentOption[] = [
  {
    id: 'room',
    label: 'Room',
    description: 'Living rooms, study rooms, or general indoor spaces',
    visionHint: 'keys, phone, wallet, glasses, remote, watch, charger, book, cup, bag, umbrella',
  },
  {
    id: 'bedroom',
    label: 'Bedroom',
    description: 'Beds, nightstands, dressers, and wardrobes',
    visionHint: 'phone, charger, glasses, watch, earbuds, jewelry, water bottle, book, wallet, medicine, keys',
  },
  {
    id: 'office',
    label: 'Office',
    description: 'Desks, workstations, shelves, and meeting tables',
    visionHint: 'laptop, mouse, ID badge, notebook, pen, phone, charger, USB cable, coffee mug, earbuds, keys, glasses',
  },
  {
    id: 'classroom',
    label: 'Classroom',
    description: 'Student desks, benches, backpacks, and podiums',
    visionHint: 'notebook, textbook, pen, pencil, calculator, water bottle, ID card, bag, umbrella, geometry box, tablet',
  },
  {
    id: 'kitchen',
    label: 'Kitchen',
    description: 'Counters, dining tables, shelves, and cabinets',
    visionHint: 'water bottle, cup, mug, keys, phone, wallet, medicine, lunch box, kitchen tools, glasses, cloth bag',
  },
  {
    id: 'car_interior',
    label: 'Car Interior',
    description: 'Seats, dashboard, console, door pockets, and trunk',
    visionHint: 'car keys, sunglasses, phone, charger cable, wallet, water bottle, umbrella, toll card, cap, bag, earbuds',
  },
  {
    id: 'bag_luggage',
    label: 'Bag & Luggage',
    description: 'Inside backpacks, handbags, purses, and suitcases',
    visionHint: 'wallet, passport, ID card, charger, power bank, earbuds, keys, glasses, medicine, pen, notebook, pouch',
  },
  {
    id: 'garden_outdoor',
    label: 'Garden & Outdoor',
    description: 'Patios, balconies, yards, benches, and pathways',
    visionHint: 'keys, hat, cap, sunglasses, phone, water bottle, umbrella, helmet, slippers, shoes, gardening tools, bag',
  },
  {
    id: 'shop_public',
    label: 'Shop & Public Places',
    description: 'Counters, cafés, waiting areas, and public seating',
    visionHint: 'wallet, phone, shopping bag, keys, umbrella, sunglasses, ID card, watch, receipt, water bottle, earbuds',
  },
  {
    id: 'custom',
    label: 'Custom Location',
    description: 'Any specific place you name yourself',
    visionHint: 'keys, phone, wallet, glasses, earbuds, charger, watch, water bottle, bag, documents, tools, personal items',
  },
];

const SCAN_ENVIRONMENT_MAP = new Map<ScanEnvironmentId, ScanEnvironmentOption>(
  SCAN_ENVIRONMENTS.map((env) => [env.id, env]),
);

export function isValidScanEnvironmentId(value: unknown): value is ScanEnvironmentId {
  return typeof value === 'string' && SCAN_ENVIRONMENT_MAP.has(value as ScanEnvironmentId);
}

export function getEnvironmentOption(envId?: ScanEnvironmentId): ScanEnvironmentOption {
  if (envId && SCAN_ENVIRONMENT_MAP.has(envId)) {
    return SCAN_ENVIRONMENT_MAP.get(envId)!;
  }
  return SCAN_ENVIRONMENTS[0];
}

export function resolveScanLocationLabel(envId: ScanEnvironmentId, customText = ''): string {
  const trimmed = customText.trim().slice(0, 50);
  if (envId === 'custom') {
    return trimmed || 'Custom Location';
  }
  return getEnvironmentOption(envId).label;
}

export const ROOM_PRESETS = [
  'Room',
  'Bedroom',
  'Office',
  'Classroom',
  'Kitchen',
  'Car Interior',
  'Bag & Luggage',
  'Garden & Outdoor',
  'Shop & Public Places',
];

export interface BagEssentialDefinition {
  id: string;
  label: string;
  labelTa: string;
  labelTanglish: string;
  keywords: string[];
}

export const BAG_ESSENTIAL_ITEMS: BagEssentialDefinition[] = [
  {
    id: 'phone',
    label: 'Phone',
    labelTa: 'போன்',
    labelTanglish: 'Phone / Mobile',
    keywords: ['phone', 'mobile', 'smartphone', 'iphone', 'android', 'cell', 'போன்', 'மொபைல்', 'கைபேசி'],
  },
  {
    id: 'keys',
    label: 'Keys',
    labelTa: 'சாவிகள்',
    labelTanglish: 'Keys / Saavi',
    keywords: ['key', 'keys', 'keychain', 'saavi', 'chavi', 'chaavi', 'savi', 'சாவி', 'சாவிகள்'],
  },
  {
    id: 'wallet',
    label: 'Wallet',
    labelTa: 'வாலெட் / பர்ஸ்',
    labelTanglish: 'Wallet / Purse',
    keywords: ['wallet', 'purse', 'billfold', 'money pouch', 'வாலெட்', 'பர்ஸ்', 'பணப்பை'],
  },
  {
    id: 'charger',
    label: 'Charger',
    labelTa: 'சார்ஜர் / கேபிள்',
    labelTanglish: 'Charger / Wire',
    keywords: ['charger', 'cable', 'adapter', 'usb', 'powerbank', 'power bank', 'wire', 'சார்ஜர்', 'கேபிள்', 'வயர்'],
  },
  {
    id: 'notebook',
    label: 'Notebook',
    labelTa: 'நோட்புக் / புத்தகம்',
    labelTanglish: 'Notebook / Book',
    keywords: ['notebook', 'book', 'diary', 'journal', 'notepad', 'puthagam', 'நோட்புக்', 'புத்தகம்'],
  },
  {
    id: 'id_card',
    label: 'ID Card',
    labelTa: 'அடையாள அட்டை',
    labelTanglish: 'ID Card / Passport',
    keywords: ['id', 'id card', 'card', 'badge', 'passport', 'license', 'aadhar', 'அட்டை', 'அடையாள', 'பாஸ்போர்ட்'],
  },
  {
    id: 'headphones',
    label: 'Headphones',
    labelTa: 'ஹெட்போன் / இயர்பட்ஸ்',
    labelTanglish: 'Headphones / Earbuds',
    keywords: ['headphone', 'headphones', 'earbud', 'earbuds', 'earphone', 'earphones', 'airpods', 'headset', 'tws', 'buds', 'ஹெட்போன்', 'இயர்பட்ஸ்', 'இயர்போன்'],
  },
  {
    id: 'bottle',
    label: 'Water Bottle',
    labelTa: 'தண்ணீர் பாட்டில்',
    labelTanglish: 'Water Bottle',
    keywords: ['bottle', 'water bottle', 'flask', 'tumbler', 'sipper', 'thanni bottle', 'பாட்டில்', 'தண்ணீர்'],
  },
];

export function buildBagEssentialChecklist(objects: DetectedPersonalObject[]): BagEssentialCheckItem[] {
  const confidenceRank: Record<LostFoundConfidence, number> = { high: 3, medium: 2, low: 1 };

  return BAG_ESSENTIAL_ITEMS.map((essential) => {
    let bestMatch: DetectedPersonalObject | null = null;
    for (const obj of objects) {
      const hay = [
        obj.label.toLowerCase(),
        obj.category.toLowerCase(),
        obj.description.toLowerCase(),
        ...obj.aliases.map((a) => a.toLowerCase()),
      ].join(' ');
      const matched = essential.keywords.some((kw) => {
        if (/^[a-z]{2,3}$/.test(kw)) {
          return new RegExp(`\\b${kw}\\b`, 'i').test(hay);
        }
        return hay.includes(kw);
      });
      if (matched) {
        if (!bestMatch || confidenceRank[obj.confidence] > confidenceRank[bestMatch.confidence]) {
          bestMatch = obj;
        }
      }
    }

    if (!bestMatch) {
      return {
        id: essential.id,
        label: essential.label,
        labelTa: essential.labelTa,
        labelTanglish: essential.labelTanglish,
        status: 'not_visible',
        note: 'Not visible in this photo — cannot be verified (may be hidden in a pocket or absent).',
      };
    }

    if (bestMatch.confidence === 'low') {
      return {
        id: essential.id,
        label: essential.label,
        labelTa: essential.labelTa,
        labelTanglish: essential.labelTanglish,
        status: 'low_confidence',
        confidence: bestMatch.confidence,
        matchedObjectId: bestMatch.id,
        note: `Partially visible as "${bestMatch.label}" (${bestMatch.positionHint}) — verify manually.`,
      };
    }

    return {
      id: essential.id,
      label: essential.label,
      labelTa: essential.labelTa,
      labelTanglish: essential.labelTanglish,
      status: 'verified',
      confidence: bestMatch.confidence,
      matchedObjectId: bestMatch.id,
      note: `Seen as "${bestMatch.label}" · ${bestMatch.positionHint}`,
    };
  });
}

export function normalizeBagAnalysis(
  raw: Record<string, unknown>,
  objects: DetectedPersonalObject[],
  scanId: string,
): BagInteriorScanMeta {
  const isBagInteriorView = raw.isBagInteriorView !== false;
  const visibilityWarning =
    typeof raw.visibilityWarning === 'string' && raw.visibilityWarning.trim()
      ? raw.visibilityWarning.trim().slice(0, 260)
      : undefined;

  const unrecognizedItems: UnrecognizedBagItem[] = Array.isArray(raw.unrecognizedItems)
    ? raw.unrecognizedItems
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const confRaw = String(item.confidence ?? 'low').toLowerCase();
          const confidence: LostFoundConfidence =
            confRaw === 'high' || confRaw === 'medium' ? confRaw : 'low';
          const box = item.box && typeof item.box === 'object' ? normalizeBoundingBox(item.box) : undefined;
          return {
            id: `${scanId}-unrec-${idx}`,
            label:
              typeof item.label === 'string' && item.label.trim()
                ? item.label.trim().slice(0, 60)
                : `Unrecognized item ${idx + 1}`,
            reason:
              typeof item.reason === 'string' && item.reason.trim()
                ? item.reason.trim().slice(0, 180)
                : 'Partially hidden, blurry, or obscured inside the bag.',
            confidence,
            ...(box ? { box } : {}),
          };
        })
        .slice(0, 12)
    : [];

  const hiddenAreaNotes: string[] = Array.isArray(raw.hiddenAreaNotes)
    ? raw.hiddenAreaNotes
        .filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
        .map((n) => n.trim().slice(0, 180))
        .slice(0, 8)
    : [];

  return {
    isBagInteriorView,
    ...(visibilityWarning ? { visibilityWarning } : {}),
    unrecognizedItems,
    hiddenAreaNotes,
    checklist: buildBagEssentialChecklist(objects),
  };
}

export function formatBagScanSummaryMultilingual(
  scan: LostFoundScanRecord,
  language: LostFoundQueryLanguage,
): { headline: string; details: string; speechText: string } {
  const detectedNames = scan.objects.map((o) => o.label);
  const bag = scan.bagAnalysis;
  const unverified = bag ? bag.checklist.filter((c) => c.status === 'not_visible') : [];
  const lowConf = bag ? bag.checklist.filter((c) => c.status === 'low_confidence') : [];
  const unrecognizedCount = bag?.unrecognizedItems.length ?? 0;

  if (language === 'tamil') {
    const headline =
      detectedNames.length > 0
        ? `பை உள்ளே ${detectedNames.length} பொருட்கள் தெளிவாக காணப்பட்டன.`
        : 'இந்த படத்தின் உள்ளே தெளிவான பொருட்கள் எதுவும் அடையாளம் காணப்படவில்லை.';
    const parts: string[] = [];
    if (detectedNames.length > 0) {
      parts.push(`காணப்பட்டவை: ${detectedNames.join(', ')}.`);
    }
    if (lowConf.length > 0) {
      parts.push(`குறைந்த உறுதி (சரிபார்க்கவும்): ${lowConf.map((c) => c.labelTa).join(', ')}.`);
    }
    if (unrecognizedCount > 0) {
      parts.push(`அடையாளம் தெரியாத/மறைந்த பொருட்கள்: ${unrecognizedCount}.`);
    }
    if (unverified.length > 0) {
      parts.push(
        `இந்த படத்தில் தெரியாததால் உறுதிப்படுத்த முடியாதவை: ${unverified.map((c) => c.labelTa).join(', ')}.`,
      );
    }
    if (bag?.visibilityWarning) {
      parts.push(`கவனம்: ${bag.visibilityWarning}`);
    }
    const details = parts.join(' ');
    return { headline, details, speechText: `${headline} ${details}`.trim() };
  }

  if (language === 'tanglish') {
    const headline =
      detectedNames.length > 0
        ? `Bag ulla ${detectedNames.length} porul clearly theriyudhu.`
        : 'Indha bag photo-la clear-a endha porulum theriyala.';
    const parts: string[] = [];
    if (detectedNames.length > 0) {
      parts.push(`Detected items: ${detectedNames.join(', ')}.`);
    }
    if (lowConf.length > 0) {
      parts.push(`Low confidence (manual check pannunga): ${lowConf.map((c) => c.labelTanglish).join(', ')}.`);
    }
    if (unrecognizedCount > 0) {
      parts.push(`${unrecognizedCount} unrecognized illana hidden object(s) irukku.`);
    }
    if (unverified.length > 0) {
      parts.push(
        `Indha photo-la theriyadha items (verify panna mudiyadhu): ${unverified.map((c) => c.labelTanglish).join(', ')}.`,
      );
    }
    if (bag?.visibilityWarning) {
      parts.push(`Note: ${bag.visibilityWarning}`);
    }
    const details = parts.join(' ');
    return { headline, details, speechText: `${headline} ${details}`.trim() };
  }

  const headline =
    detectedNames.length > 0
      ? `${detectedNames.length} object${detectedNames.length === 1 ? '' : 's'} clearly visible inside the bag.`
      : 'No objects could be clearly verified inside this bag photo.';
  const parts: string[] = [];
  if (detectedNames.length > 0) {
    parts.push(`Visible: ${detectedNames.join(', ')}.`);
  }
  if (lowConf.length > 0) {
    parts.push(`Low confidence (verify manually): ${lowConf.map((c) => c.label).join(', ')}.`);
  }
  if (unrecognizedCount > 0) {
    parts.push(`${unrecognizedCount} unrecognized or obscured item${unrecognizedCount === 1 ? '' : 's'} flagged.`);
  }
  if (unverified.length > 0) {
    parts.push(
      `Not visible in this photo (cannot be verified): ${unverified.map((c) => c.label).join(', ')}.`,
    );
  }
  if (bag?.visibilityWarning) {
    parts.push(`Visibility note: ${bag.visibilityWarning}`);
  }
  const details = parts.join(' ');
  return { headline, details, speechText: `${headline} ${details}`.trim() };
}

export function buildBagChecklistCopyText(
  scan: LostFoundScanRecord,
  language: LostFoundQueryLanguage,
): string {
  const summary = formatBagScanSummaryMultilingual(scan, language);
  const lines: string[] = [
    `MAX Smart Bag Interior Checklist (${scan.roomLabel})`,
    `Scanned: ${new Date(scan.scannedAt).toLocaleString()}`,
    summary.headline,
    '',
    'Detected Objects:',
  ];
  if (scan.objects.length === 0) {
    lines.push('- None clearly visible');
  } else {
    for (const obj of scan.objects) {
      lines.push(`[x] ${obj.label} (${obj.confidence} confidence) - ${obj.positionHint}`);
    }
  }
  if (scan.bagAnalysis) {
    lines.push('', 'Essential Belongings Check:');
    for (const item of scan.bagAnalysis.checklist) {
      const displayLabel =
        language === 'tamil'
          ? item.labelTa
          : language === 'tanglish'
            ? item.labelTanglish
            : item.label;
      const mark = item.status === 'verified' ? '[x]' : item.status === 'low_confidence' ? '[~]' : '[ ]';
      const statusText =
        item.status === 'verified'
          ? `Verified (${item.confidence})`
          : item.status === 'low_confidence'
            ? 'Low confidence — verify manually'
            : 'Not visible — cannot be verified';
      lines.push(`${mark} ${displayLabel}: ${statusText}`);
    }
    if (scan.bagAnalysis.unrecognizedItems.length > 0) {
      lines.push('', 'Unrecognized / Partially Hidden:');
      for (const u of scan.bagAnalysis.unrecognizedItems) {
        lines.push(`[?] ${u.label} (${u.confidence}) - ${u.reason}`);
      }
    }
    if (scan.bagAnalysis.hiddenAreaNotes.length > 0) {
      lines.push('', 'Areas That Cannot Be Verified:');
      for (const note of scan.bagAnalysis.hiddenAreaNotes) {
        lines.push(`- ${note}`);
      }
    }
  }
  return lines.join('\n');
}

export const QUICK_MULTILINGUAL_QUERIES: Array<{ label: string; query: string }> = [
  { label: 'Keys (EN)', query: 'Where are my keys?' },
  { label: 'Phone (EN)', query: 'Where is my phone?' },
  { label: 'Wallet (EN)', query: 'Where did I leave my wallet?' },
  { label: 'சாவி (TA)', query: 'என் சாவி எங்கே?' },
  { label: 'Tanglish', query: 'En specs enga irukku?' },
];

// Multilingual synonym groups (English + Tamil + Tanglish)
const SYNONYM_GROUPS: string[][] = [
  ['key', 'keys', 'keychain', 'car key', 'bike key', 'house key', 'saavi', 'chavi', 'chaavi', 'savi', 'சாவி', 'சாவிகள்'],
  ['phone', 'mobile', 'smartphone', 'cell', 'cellphone', 'iphone', 'android', 'fon', 'pon', 'போன்', 'மொபைல்', 'கைபேசி'],
  ['wallet', 'purse', 'billfold', 'money pouch', 'valet', 'வாலெட்', 'பர்ஸ்', 'பணப்பை'],
  ['glasses', 'spectacles', 'specs', 'eyeglass', 'eyeglasses', 'sunglasses', 'shades', 'kannadi', 'kannadiye', 'கண்ணாடி', 'ஸ்பெக்ஸ்'],
  ['earbuds', 'airpods', 'headphones', 'earphones', 'headset', 'buds', 'tws', 'ஹெட்போன்', 'இயர்பட்ஸ்', 'இயர்போன்'],
  ['charger', 'cable', 'adapter', 'usb', 'wire', 'powerbank', 'power bank', 'சார்ஜர்', 'வயர்', 'கேபிள்'],
  ['watch', 'smartwatch', 'wristwatch', 'கடிகாரம்', 'வாட்ச்'],
  ['bottle', 'water bottle', 'flask', 'tumbler', 'thanni bottle', 'பாட்டில்', 'தண்ணீர் பாட்டில்'],
  ['bag', 'backpack', 'handbag', 'laptop bag', 'tote', 'pouch', 'pai', 'பை', 'பேக்'],
  ['remote', 'tv remote', 'ac remote', 'ரிமோட்'],
  ['id', 'id card', 'card', 'credit card', 'debit card', 'passport', 'license', 'badge', 'அட்டை', 'பாஸ்போர்ட்'],
  ['book', 'notebook', 'diary', 'journal', 'puthagam', 'புத்தகம்', 'நோட்புக்'],
  ['pen', 'pencil', 'marker', 'stylus', 'பேனா', 'பென்சில்'],
  ['laptop', 'notebook computer', 'macbook', 'computer', 'லேப்டாப்'],
  ['tablet', 'ipad', 'tab', 'டேப்லெட்'],
  ['mouse', 'wireless mouse', 'மவுஸ்'],
  ['umbrella', 'kudai', 'குடை'],
  ['shoe', 'shoes', 'slipper', 'slippers', 'sandals', 'cheruppu', 'செருப்பு', 'ஷூ'],
  ['cap', 'hat', 'helmet', 'thoppi', 'தொப்பி', 'ஹெல்மெட்'],
  ['ring', 'necklace', 'bracelet', 'jewelry', 'modhiram', 'மோதிரம்'],
  ['medicine', 'pills', 'tablet box', 'inhaler', 'marundhu', 'மருந்து'],
  ['cup', 'mug', 'glass', 'coffee mug', 'கப்', 'மக்'],
];

const STOP_WORDS = new Set([
  'where', 'are', 'is', 'was', 'were', 'my', 'the', 'did', 'i', 'leave', 'put', 'keep', 'find', 'locate', 'look', 'for',
  'last', 'seen', 'saw', 'have', 'you', 'can', 'me', 'help', 'a', 'an', 'in', 'on', 'at', 'of', 'item', 'items', 'thing', 'things', 'object', 'objects',
  'enga', 'enge', 'irukku', 'iruku', 'en', 'ennoda', 'paathiya', 'pathiya', 'kandu', 'pidi', 'theriyuma',
  'vaichen', 'vaithen', 'vechen', 'la', 'oda',
  'என்', 'என்னுடைய', 'எங்கே', 'இருக்கு', 'இருக்கிறது', 'பார்த்தாயா', 'வைத்தேன்', 'எங்கு', 'கடைசியாக',
]);

export function detectQueryLanguage(
  query: string,
  fallbackMode: LanguageMode = 'english',
): LostFoundQueryLanguage {
  if (/[\u0B80-\u0BFF]/.test(query)) return 'tamil';
  if (/\b(enga|enge|irukku|iruku|ennoda|saavi|chavi|kannadi|paathiya|pathiya|kudai|puthagam|cheruppu|vaichen|vechen|marundhu)\b/i.test(query)) {
    return 'tanglish';
  }
  if (fallbackMode === 'tamil') return 'tamil';
  if (fallbackMode === 'tanglish') return 'tanglish';
  return 'english';
}

export function extractTargetTerm(query: string): string {
  const cleaned = query
    .toLowerCase()
    .replace(/[?!.,;:"'()[\]{}]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleaned) return '';

  const tokens = cleaned
    .split(' ')
    .filter((t) => t.length > 0 && !STOP_WORDS.has(t));
  if (tokens.length > 0) return tokens.join(' ');
  return cleaned;
}

function getExpandedTerms(term: string): Set<string> {
  const normalized = term.toLowerCase().trim();
  const expanded = new Set<string>();
  if (!normalized) return expanded;
  expanded.add(normalized);
  for (const tok of normalized.split(/\s+/)) {
    if (tok.length >= 2) expanded.add(tok);
    if (tok.endsWith('s') && tok.length >= 4) expanded.add(tok.slice(0, -1));
  }

  for (const group of SYNONYM_GROUPS) {
    const hitsGroup = group.some(
      (word) =>
        normalized === word ||
        normalized.includes(word) ||
        Array.from(expanded).some((t) => t === word || (t.length >= 3 && word.includes(t))),
    );
    if (hitsGroup) {
      for (const word of group) expanded.add(word);
    }
  }
  return expanded;
}

export function normalizeBoundingBox(raw: unknown): BoundingBox {
  const clamp = (n: number) => Math.max(0, Math.min(1000, Math.round(n)));
  if (!raw || typeof raw !== 'object') {
    return { ymin: 150, xmin: 150, ymax: 650, xmax: 650 };
  }
  const obj = raw as Record<string, unknown>;
  const ymin = clamp(Number(obj.ymin) || 0);
  const xmin = clamp(Number(obj.xmin) || 0);
  const ymax = clamp(Number(obj.ymax) || 0);
  const xmax = clamp(Number(obj.xmax) || 0);

  const safeYmin = Math.min(ymin, ymax);
  const safeYmax = Math.max(safeYmin + 35, Math.max(ymin, ymax));
  const safeXmin = Math.min(xmin, xmax);
  const safeXmax = Math.max(safeXmin + 35, Math.max(xmin, xmax));

  return {
    ymin: Math.min(960, safeYmin),
    xmin: Math.min(960, safeXmin),
    ymax: Math.min(1000, safeYmax),
    xmax: Math.min(1000, safeXmax),
  };
}

export function normalizeLostFoundScanResponse(
  raw: Record<string, unknown>,
  meta: {
    roomLabel: string;
    environmentType?: ScanEnvironmentId;
    imageDataUrl: string;
    thumbnailDataUrl: string;
    model: string;
  },
): LostFoundScanRecord {
  const scanId = `scan-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`;
  const scannedAt = new Date().toISOString();
  const roomLabel = meta.roomLabel.trim().slice(0, 50) || 'Location Scan';

  const summary =
    typeof raw.sceneSummary === 'string' && raw.sceneSummary.trim()
      ? raw.sceneSummary.trim().slice(0, 320)
      : 'Place scan completed.';

  const objects: DetectedPersonalObject[] = Array.isArray(raw.objects)
    ? raw.objects
        .filter((item): item is Record<string, unknown> => Boolean(item && typeof item === 'object'))
        .map((item, idx) => {
          const confRaw = String(item.confidence ?? 'medium').toLowerCase();
          const confidence: LostFoundConfidence =
            confRaw === 'high' || confRaw === 'low' ? confRaw : 'medium';
          const label =
            typeof item.label === 'string' && item.label.trim()
              ? item.label.trim().slice(0, 60)
              : `Object ${idx + 1}`;
          const aliases = Array.isArray(item.aliases)
            ? item.aliases
                .filter((a): a is string => typeof a === 'string' && a.trim().length > 0)
                .map((a) => a.trim().toLowerCase().slice(0, 40))
                .slice(0, 8)
            : [];

          return {
            id: `${scanId}-obj-${idx}`,
            label,
            category:
              typeof item.category === 'string' && item.category.trim()
                ? item.category.trim().slice(0, 40)
                : 'Personal Item',
            confidence,
            description:
              typeof item.description === 'string' && item.description.trim()
                ? item.description.trim().slice(0, 220)
                : label,
            positionHint:
              typeof item.positionHint === 'string' && item.positionHint.trim()
                ? item.positionHint.trim().slice(0, 180)
                : `Visible in ${roomLabel}`,
            aliases,
            box: normalizeBoundingBox(item.box),
            roomLabel,
            scanId,
            scannedAt,
          };
        })
        .slice(0, 24)
    : [];

  const bagAnalysis =
    meta.environmentType === 'bag_luggage'
      ? normalizeBagAnalysis(raw, objects, scanId)
      : undefined;

  return {
    id: scanId,
    roomLabel,
    ...(meta.environmentType ? { environmentType: meta.environmentType } : {}),
    scannedAt,
    imageDataUrl: meta.imageDataUrl,
    thumbnailDataUrl: meta.thumbnailDataUrl,
    summary,
    objects,
    model: meta.model,
    ...(bagAnalysis ? { bagAnalysis } : {}),
  };
}

export function formatRelativeScanTime(iso: string, nowMs = Date.now()): string {
  const ts = Date.parse(iso);
  if (!Number.isFinite(ts)) return 'Unknown time';
  const diffSec = Math.max(0, Math.floor((nowMs - ts) / 1000));
  if (diffSec < 60) return 'Just now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  return `${diffDay}d ago`;
}

/**
 * Searches ONLY actual scanned object history.
 * Strictly refuses to claim an object's location when no matching image/scan evidence exists.
 */
export function searchLostFoundHistory(
  scans: LostFoundScanRecord[],
  query: string,
  languageMode: LanguageMode = 'english',
): LostFoundSearchResult {
  const language = detectQueryLanguage(query, languageMode);
  const targetTerm = extractTargetTerm(query);
  const expanded = getExpandedTerms(targetTerm);

  if (!targetTerm || expanded.size === 0) {
    const emptyMsg =
      language === 'tamil'
        ? 'தேட விரும்பும் பொருளை உள்ளிடவும் அல்லது அறையை ஸ்கேன் செய்யவும்.'
        : language === 'tanglish'
          ? 'Theda vendiya porul peyarai type pannunga illana room scan pannunga.'
          : 'Enter an object name (like "keys", "wallet", or "phone") or scan a room first.';
    return { query, targetTerm: '', language, hasEvidence: false, answer: emptyMsg, matches: [] };
  }

  const matches: LostFoundMatchItem[] = [];
  for (const scan of scans) {
    for (const obj of scan.objects) {
      const labelLower = obj.label.toLowerCase();
      const envLabel = scan.environmentType ? getEnvironmentOption(scan.environmentType).label.toLowerCase() : '';
      const haystack = [
        labelLower,
        obj.category.toLowerCase(),
        obj.description.toLowerCase(),
        obj.positionHint.toLowerCase(),
        obj.roomLabel.toLowerCase(),
        envLabel,
        ...obj.aliases.map((a) => a.toLowerCase()),
      ].join(' ');

      let score = 0;
      if (labelLower === targetTerm) score += 100;
      else if (labelLower.includes(targetTerm)) score += 75;

      for (const term of expanded) {
        if (term.length < 2) continue;
        if (labelLower === term) score += 60;
        else if (labelLower.includes(term)) score += 40;
        else if (obj.aliases.some((a) => a.toLowerCase().includes(term))) score += 35;
        else if (haystack.includes(term)) score += 15;
      }

      if (score > 0) {
        matches.push({ object: obj, scan, score });
      }
    }
  }

  matches.sort((a, b) => {
    if (b.score !== a.score) return b.score - a.score;
    return Date.parse(b.scan.scannedAt) - Date.parse(a.scan.scannedAt);
  });

  if (matches.length === 0) {
    const honestAnswer =
      language === 'tamil'
        ? `"${targetTerm}" கிடைக்கக்கூடிய ஸ்கேன் படங்களில் காணப்படவில்லை. நான் யூகிக்க மாட்டேன் — முதலில் அந்த இடத்தின் புகைப்படத்தை ஸ்கேன் அல்லது பதிவேற்றம் செய்யவும்.`
        : language === 'tanglish'
          ? `"${targetTerm}" available scanned images-la kidaikkala. Naan guess panna maaten — modhalla oru photo scan illana upload pannunga.`
          : `"${targetTerm}" was not found in the available scanned images, so I cannot guess its location. Please scan the place or upload a photo first.`;

    return {
      query,
      targetTerm,
      language,
      hasEvidence: false,
      answer: honestAnswer,
      matches: [],
    };
  }

  const best = matches[0];
  const when = formatRelativeScanTime(best.scan.scannedAt);
  const answer =
    language === 'tamil'
      ? `கடைசியாக ஸ்கேன் செய்த ஆதாரத்தின்படி, ${best.object.label} "${best.object.roomLabel}" பகுதியில் காணப்பட்டது (${when}): ${best.object.positionHint}.`
      : language === 'tanglish'
        ? `Last scan evidence padi, ${best.object.label} "${best.object.roomLabel}"-la therinjadhu (${when}): ${best.object.positionHint}.`
        : `Based on your last scan (${when}), ${best.object.label} was seen in ${best.object.roomLabel}: ${best.object.positionHint}.`;

  return {
    query,
    targetTerm,
    language,
    hasEvidence: true,
    answer,
    matches: matches.slice(0, 12),
  };
}

export function createDefaultLostFoundState(): LostFoundPersistenceState {
  return {
    version: 1,
    scans: [],
    defaultRoomLabel: SCAN_ENVIRONMENTS[0].label,
    defaultEnvironment: 'room',
  };
}

export function normalizeLoadedLostFoundState(raw: unknown): LostFoundPersistenceState {
  const fallback = createDefaultLostFoundState();
  if (!raw || typeof raw !== 'object') return fallback;
  const data = raw as Partial<LostFoundPersistenceState>;

  const scans: LostFoundScanRecord[] = Array.isArray(data.scans)
    ? data.scans
        .filter(
          (s): s is LostFoundScanRecord =>
            Boolean(
              s &&
                typeof s.id === 'string' &&
                typeof s.roomLabel === 'string' &&
                typeof s.scannedAt === 'string' &&
                typeof s.imageDataUrl === 'string' &&
                Array.isArray(s.objects),
            ),
        )
        .map((s) => ({
          ...s,
          ...(isValidScanEnvironmentId(s.environmentType) ? { environmentType: s.environmentType } : {}),
        }))
        .slice(0, MAX_LOST_FOUND_SCANS)
    : [];

  return {
    version: 1,
    scans,
    defaultRoomLabel:
      typeof data.defaultRoomLabel === 'string' && data.defaultRoomLabel.trim()
        ? data.defaultRoomLabel.trim().slice(0, 50)
        : fallback.defaultRoomLabel,
    defaultEnvironment: isValidScanEnvironmentId(data.defaultEnvironment)
      ? data.defaultEnvironment
      : fallback.defaultEnvironment,
  };
}

// Safe client persistence with in-memory fallback
const lostFoundMemoryFallback = new Map<string, string>();

export function loadLostFoundState(): LostFoundPersistenceState {
  let raw: string | null = null;
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      raw = window.localStorage.getItem(LOST_FOUND_STORAGE_KEY);
    }
  } catch {
    raw = null;
  }
  if (!raw) raw = lostFoundMemoryFallback.get(LOST_FOUND_STORAGE_KEY) ?? null;
  if (!raw) return createDefaultLostFoundState();
  try {
    return normalizeLoadedLostFoundState(JSON.parse(raw));
  } catch {
    return createDefaultLostFoundState();
  }
}

export function saveLostFoundState(state: LostFoundPersistenceState): { ok: boolean } {
  const trimmed: LostFoundPersistenceState = {
    version: 1,
    scans: state.scans.slice(0, MAX_LOST_FOUND_SCANS),
    defaultRoomLabel: state.defaultRoomLabel,
    ...(isValidScanEnvironmentId(state.defaultEnvironment)
      ? { defaultEnvironment: state.defaultEnvironment }
      : {}),
  };
  const serialized = JSON.stringify(trimmed);
  lostFoundMemoryFallback.set(LOST_FOUND_STORAGE_KEY, serialized);
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.setItem(LOST_FOUND_STORAGE_KEY, serialized);
      return { ok: true };
    }
  } catch {
    // Retry saving fewer scans if quota exceeded by base64 thumbnails
    try {
      const compact: LostFoundPersistenceState = {
        ...trimmed,
        scans: trimmed.scans.slice(0, 6).map((s) => ({
          ...s,
          imageDataUrl: s.thumbnailDataUrl || s.imageDataUrl,
        })),
      };
      const compactStr = JSON.stringify(compact);
      if (typeof window !== 'undefined' && window.localStorage) {
        window.localStorage.setItem(LOST_FOUND_STORAGE_KEY, compactStr);
        return { ok: true };
      }
    } catch {
      // Kept safely in memory
    }
  }
  return { ok: false };
}

export type CameraBlockReason =
  | 'ok'
  | 'insecure_context'
  | 'api_unavailable'
  | 'iframe_policy_blocked';

export interface CameraEnvironmentReport {
  isInIframe: boolean;
  isSecureContext: boolean;
  hasMediaDevices: boolean;
  policyAllowsCamera: boolean | null;
  canAttemptLiveCamera: boolean;
  reason: CameraBlockReason;
  message: string | null;
}

export interface CameraEnvInput {
  isInIframe: boolean;
  isSecureContext: boolean;
  hasMediaDevices: boolean;
  policyAllowsCamera: boolean | null;
}

export function diagnoseCameraEnvironment(input: CameraEnvInput): CameraEnvironmentReport {
  if (!input.isSecureContext) {
    return {
      ...input,
      canAttemptLiveCamera: false,
      reason: 'insecure_context',
      message:
        'Live camera requires a secure HTTPS connection. Use Take Photo or Upload Photo below instead.',
    };
  }
  if (!input.hasMediaDevices) {
    return {
      ...input,
      canAttemptLiveCamera: false,
      reason: 'api_unavailable',
      message:
        'This browser preview does not expose live camera streaming. Use Take Photo or Upload Photo below.',
    };
  }
  if (input.policyAllowsCamera === false) {
    return {
      ...input,
      canAttemptLiveCamera: false,
      reason: 'iframe_policy_blocked',
      message: input.isInIframe
        ? 'Camera access is blocked by the preview iframe permissions policy (which also hides Camera in Chrome site permissions). Use Take Photo (system camera) or Upload Photo below, or open the app in a full browser tab.'
        : 'Camera access is disabled by this page permissions policy. Use Take Photo or Upload Photo below.',
    };
  }
  return {
    ...input,
    canAttemptLiveCamera: true,
    reason: 'ok',
    message: null,
  };
}

export function detectCameraEnvironment(): CameraEnvironmentReport {
  let isInIframe = false;
  try {
    isInIframe = typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    // Accessing window.top throws SecurityError inside cross-origin iframes
    isInIframe = true;
  }

  const isSecureContext =
    typeof window !== 'undefined' ? window.isSecureContext !== false : true;
  const hasMediaDevices =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');

  let policyAllowsCamera: boolean | null = null;
  try {
    if (typeof document !== 'undefined') {
      const docWithPolicy = document as Document & {
        permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
        featurePolicy?: { allowsFeature?: (name: string) => boolean };
      };
      const policy = docWithPolicy.permissionsPolicy || docWithPolicy.featurePolicy;
      if (policy && typeof policy.allowsFeature === 'function') {
        policyAllowsCamera = policy.allowsFeature('camera');
      }
    }
  } catch {
    policyAllowsCamera = null;
  }

  return diagnoseCameraEnvironment({
    isInIframe,
    isSecureContext,
    hasMediaDevices,
    policyAllowsCamera,
  });
}

export function classifyCameraError(
  err: unknown,
  isInIframe: boolean,
  policyAllowsCamera: boolean | null,
): { title: string; message: string; isIframeRestriction: boolean; shouldRetryRelaxed: boolean } {
  const name = err instanceof Error ? err.name : '';
  const rawMsg = err instanceof Error ? err.message : '';

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      title: 'Camera Format Unsupported',
      message: 'Selected camera lens settings are unavailable. Retrying with default camera settings.',
      isIframeRestriction: false,
      shouldRetryRelaxed: true,
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      title: 'Camera Busy',
      message:
        'Another app or browser tab may be using the camera. Close it and retry, or use Take Photo / Upload Photo.',
      isIframeRestriction: false,
      shouldRetryRelaxed: false,
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      title: 'No Camera Detected',
      message: 'No camera device was found. Use Upload Photo to scan a room picture instead.',
      isIframeRestriction: false,
      shouldRetryRelaxed: false,
    };
  }

  if (
    name === 'SecurityError' ||
    policyAllowsCamera === false ||
    (name === 'NotAllowedError' && isInIframe && /policy|disallowed|iframe|permission policy/i.test(rawMsg))
  ) {
    return {
      title: 'Preview Iframe Blocked Camera',
      message:
        'The embedded preview frame is blocking live camera access, so Chrome does not show a camera prompt. Refresh the preview after updating permissions, open the app directly in Chrome, or use Take Photo / Upload Photo below.',
      isIframeRestriction: true,
      shouldRetryRelaxed: false,
    };
  }

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      title: isInIframe ? 'Camera Permission Blocked' : 'Camera Permission Denied',
      message: isInIframe
        ? 'Chrome blocked camera access inside the preview iframe (site permissions may omit Camera when delegated by the parent frame). Allow camera for the preview host in Chrome settings, open the app in its own tab, or use Take Photo / Upload Photo below.'
        : 'Camera permission was denied. Enable Camera in Chrome site settings for this page and retry, or use Take Photo / Upload Photo below.',
      isIframeRestriction: isInIframe,
      shouldRetryRelaxed: false,
    };
  }

  return {
    title: 'Camera Unavailable',
    message: rawMsg
      ? `Could not open live camera (${rawMsg}). Use Take Photo or Upload Photo below instead.`
      : 'Could not open live camera on this device. Use Take Photo or Upload Photo below instead.',
    isIframeRestriction: false,
    shouldRetryRelaxed: false,
  };
}

