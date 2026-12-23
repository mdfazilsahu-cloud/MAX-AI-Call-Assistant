export type LostFoundConfidence = 'high' | 'medium' | 'low';

export type LostFoundQueryLanguage = 'english' | 'tamil' | 'tanglish';

export type BagScanChecklistStatus = 'verified' | 'low_confidence' | 'not_visible';

export interface BagEssentialCheckItem {
  id: string;
  label: string;
  labelTa: string;
  labelTanglish: string;
  status: BagScanChecklistStatus;
  confidence?: LostFoundConfidence;
  matchedObjectId?: string;
  note: string;
}

export interface UnrecognizedBagItem {
  id: string;
  label: string;
  reason: string;
  confidence: LostFoundConfidence;
  box?: BoundingBox;
}

export interface BagInteriorScanMeta {
  isBagInteriorView: boolean;
  visibilityWarning?: string;
  unrecognizedItems: UnrecognizedBagItem[];
  hiddenAreaNotes: string[];
  checklist: BagEssentialCheckItem[];
}

export type ScanEnvironmentId =
  | 'room'
  | 'bedroom'
  | 'office'
  | 'classroom'
  | 'kitchen'
  | 'car_interior'
  | 'bag_luggage'
  | 'garden_outdoor'
  | 'shop_public'
  | 'custom';

export interface ScanEnvironmentOption {
  id: ScanEnvironmentId;
  label: string;
  description: string;
  visionHint: string;
}

export interface BoundingBox {
  ymin: number; // 0..1000
  xmin: number; // 0..1000
  ymax: number; // 0..1000
  xmax: number; // 0..1000
}

export interface DetectedPersonalObject {
  id: string;
  label: string;
  category: string;
  confidence: LostFoundConfidence;
  description: string;
  positionHint: string;
  aliases: string[];
  box: BoundingBox;
  roomLabel: string;
  scanId: string;
  scannedAt: string;
}

export interface LostFoundScanRecord {
  id: string;
  roomLabel: string;
  environmentType?: ScanEnvironmentId;
  scannedAt: string;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  summary: string;
  objects: DetectedPersonalObject[];
  model: string;
  bagAnalysis?: BagInteriorScanMeta;
}

export interface LostFoundMatchItem {
  object: DetectedPersonalObject;
  scan: LostFoundScanRecord;
  score: number;
}

export interface LostFoundSearchResult {
  query: string;
  targetTerm: string;
  language: LostFoundQueryLanguage;
  hasEvidence: boolean;
  answer: string;
  matches: LostFoundMatchItem[];
}

export interface LostFoundPersistenceState {
  version: 1;
  scans: LostFoundScanRecord[];
  defaultRoomLabel: string;
  defaultEnvironment?: ScanEnvironmentId;
}

export type ClosedBagUncertainty = 'high' | 'very_high' | 'extreme';

export type ClosedBagZone =
  | 'top_pocket'
  | 'front_pocket'
  | 'main_upper'
  | 'main_center'
  | 'main_bottom'
  | 'side_left'
  | 'side_right';

export type ClosedBagContextId =
  | 'everyday'
  | 'office'
  | 'college'
  | 'travel'
  | 'gym'
  | 'shopping';

export interface ClosedBagVisualRegion {
  x: number; // 0..100 (% inside bag silhouette)
  y: number; // 0..100
  w: number; // 10..42
  h: number; // 8..32
}

export interface ClosedBagEstimatedItem {
  id: string;
  name: string;
  category: string;
  zone: ClosedBagZone;
  probability: number; // 5..85 — never 100% because closed bags cannot be seen through
  uncertainty: ClosedBagUncertainty;
  uncertaintyReason: string;
  externalCue: string;
  silhouetteType: 'phone' | 'keys' | 'wallet' | 'charger' | 'laptop' | 'book' | 'bottle' | 'earbuds' | 'glasses' | 'pouch' | 'generic';
  region: ClosedBagVisualRegion;
}

export interface ClosedBagEstimateRecord {
  id: string;
  scannedAt: string;
  bagType: string;
  bagColorMaterial: string;
  contextId: ClosedBagContextId;
  imageDataUrl: string;
  thumbnailDataUrl: string;
  externalObservations: string[];
  disclaimer: string;
  isRealXray: false;
  requiresHardwareForRealDetection: true;
  estimatedItems: ClosedBagEstimatedItem[];
  summary: string;
  language: LostFoundQueryLanguage;
  model: string;
}

export interface ClosedBagPersistenceState {
  version: 1;
  estimates: ClosedBagEstimateRecord[];
  defaultContextId: ClosedBagContextId;
}
