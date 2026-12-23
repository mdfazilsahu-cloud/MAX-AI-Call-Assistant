import type { LanguageMode, RobotEmotion } from './robot';

export type ArModeKind = 'webxr' | 'camera_overlay' | 'studio_3d';

export type ArRobotAction = 'idle' | 'wave' | 'walk' | 'think' | 'talk' | 'happy';

export type ArTrackingState =
  | 'initializing'
  | 'scanning_surface'
  | 'ready_to_place'
  | 'anchored'
  | 'overlay_untracked'
  | 'studio_interactive';

export type ArGestureMode = 'move' | 'rotate';

export interface ArCapabilitiesInput {
  isSecureContext: boolean;
  isInIframe: boolean;
  hasMediaDevices: boolean;
  policyAllowsCamera: boolean | null;
  policyAllowsXr: boolean | null;
  hasWebXrApi: boolean;
  supportsImmersiveAr: boolean;
  isLowPerformanceDevice: boolean;
}

export interface ArCapabilities extends ArCapabilitiesInput {
  recommendedMode: ArModeKind;
  cameraAvailable: boolean;
  reasonCode:
    | 'webxr_supported'
    | 'camera_overlay_non_xr'
    | 'camera_overlay_iframe'
    | 'studio_insecure_context'
    | 'studio_camera_blocked'
    | 'studio_no_camera_api';
  summaryTitle: string;
  summaryDetail: string;
  limitations: string[];
}

export interface ArChatTurn {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  detectedLanguage?: Exclude<LanguageMode, 'auto'>;
  emotion?: RobotEmotion;
  source?: string;
  timestamp: number;
}

export interface ArPlacementSnapshot {
  x: number;
  z: number;
  rotationY: number;
  scale: number;
  surfaceDetected: boolean;
  isAnchored: boolean;
  trackingState: ArTrackingState;
}
