import type { ArCapabilities, ArCapabilitiesInput, ArModeKind } from '../types/arCompanion';

export const AR_MIN_SCALE = 0.35;
export const AR_MAX_SCALE = 2.4;
export const AR_MAX_OFFSET = 2.8;

/**
 * Pure decision helper choosing the highest-fidelity honest AR mode supported
 * by the current browser, permissions policy, and device capabilities.
 * Never claims WebXR surface tracking unless `supportsImmersiveAr` is true
 * and the page permissions policy does not block `xr-spatial-tracking`.
 */
export function evaluateArCapabilities(input: ArCapabilitiesInput): ArCapabilities {
  const cameraBlockedByPolicy = input.policyAllowsCamera === false;
  const xrBlockedByPolicy = input.policyAllowsXr === false;
  const cameraAvailable = input.isSecureContext && input.hasMediaDevices && !cameraBlockedByPolicy;

  if (
    input.isSecureContext &&
    input.hasWebXrApi &&
    input.supportsImmersiveAr &&
    !xrBlockedByPolicy &&
    !cameraBlockedByPolicy
  ) {
    return {
      ...input,
      cameraAvailable,
      recommendedMode: 'webxr',
      reasonCode: 'webxr_supported',
      summaryTitle: 'WebXR World-Tracked AR Ready',
      summaryDetail:
        'Your browser supports WebXR immersive-ar with real surface hit-testing and spatial anchors.',
      limitations: [
        'Requires adequate room lighting and textured floor surfaces for stable ARCore tracking.',
        'MAX uses a procedural articulated Three.js robot model rather than a scanned photogrammetry .glb asset.',
      ],
    };
  }

  if (cameraAvailable) {
    const isIframeBlock = input.isInIframe && (xrBlockedByPolicy || !input.supportsImmersiveAr);
    return {
      ...input,
      cameraAvailable: true,
      recommendedMode: 'camera_overlay',
      reasonCode: isIframeBlock ? 'camera_overlay_iframe' : 'camera_overlay_non_xr',
      summaryTitle: 'Camera Pass-Through Overlay (No World Tracking)',
      summaryDetail: isIframeBlock
        ? 'Embedded preview frames or this browser cannot start WebXR spatial tracking. You can still place MAX over your live camera view and drag, pinch, or rotate manually.'
        : 'This browser does not support WebXR immersive-ar hit-testing. Live camera overlay is available without real-world floor detection or persistent anchors.',
      limitations: [
        'No real-world surface detection, depth occlusion, or SLAM anchoring in Camera Overlay mode.',
        'Reposition, rotate, and resize MAX manually using touch gestures or the dock controls.',
        'For real WebXR floor anchoring, open this app directly in HTTPS Chrome on an ARCore-supported Android phone.',
      ],
    };
  }

  if (!input.isSecureContext) {
    return {
      ...input,
      cameraAvailable: false,
      recommendedMode: 'studio_3d',
      reasonCode: 'studio_insecure_context',
      summaryTitle: 'Interactive 3D Companion Mode (HTTPS Required for AR)',
      summaryDetail:
        'Camera and WebXR APIs require a secure HTTPS origin. Interactive 3D Companion Mode lets you talk to and animate the full-body MAX robot without camera access.',
      limitations: [
        'No live camera background or real-world AR tracking on insecure HTTP origins.',
        'Use HTTPS Chrome on Android to enable live camera overlay or WebXR AR.',
      ],
    };
  }

  if (cameraBlockedByPolicy) {
    return {
      ...input,
      cameraAvailable: false,
      recommendedMode: 'studio_3d',
      reasonCode: 'studio_camera_blocked',
      summaryTitle: 'Interactive 3D Companion Mode (Camera Blocked by Policy)',
      summaryDetail: input.isInIframe
        ? 'This embedded preview iframe blocks camera and XR permissions policy, so Chrome cannot open the camera feed here. Open the app in a full HTTPS browser tab for live AR.'
        : 'The page permissions policy disables camera access. You can still interact and speak with full-body MAX in 3D Companion Mode.',
      limitations: [
        'No live camera stream is shown while permissions policy blocks camera access.',
        'Open the deployed HTTPS URL directly in Android Chrome for Camera Overlay or WebXR AR.',
      ],
    };
  }

  return {
    ...input,
    cameraAvailable: false,
    recommendedMode: 'studio_3d',
    reasonCode: 'studio_no_camera_api',
    summaryTitle: 'Interactive 3D Companion Mode (No Camera API)',
    summaryDetail:
      'Live camera streaming is unavailable in this browser environment. Interact with the full-body articulated MAX robot in 3D Companion Mode instead.',
    limitations: [
      'No live camera stream or WebXR spatial tracking is available on this device/browser.',
    ],
  };
}

export function getArModeBadgeLabel(mode: ArModeKind, isAnchored: boolean): string {
  if (mode === 'webxr') {
    return isAnchored ? 'WebXR AR · Anchored' : 'WebXR AR · Surface Scan';
  }
  if (mode === 'camera_overlay') {
    return 'Camera Overlay · No Tracking';
  }
  return '3D Companion Mode';
}

export function clampArScale(scale: number): number {
  if (!Number.isFinite(scale)) return 1;
  return Math.max(AR_MIN_SCALE, Math.min(AR_MAX_SCALE, scale));
}

export function clampArOffset(x: number, z: number): { x: number; z: number } {
  const safeX = Number.isFinite(x) ? x : 0;
  const safeZ = Number.isFinite(z) ? z : 0;
  return {
    x: Math.max(-AR_MAX_OFFSET, Math.min(AR_MAX_OFFSET, safeX)),
    z: Math.max(-AR_MAX_OFFSET, Math.min(AR_MAX_OFFSET, safeZ)),
  };
}

export function normalizeArRotation(radians: number): number {
  if (!Number.isFinite(radians)) return 0;
  const twoPi = Math.PI * 2;
  let value = radians % twoPi;
  if (value > Math.PI) value -= twoPi;
  if (value < -Math.PI) value += twoPi;
  return value;
}

export function detectIsInIframe(): boolean {
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

function readPermissionsPolicy(featureName: string): boolean | null {
  try {
    if (typeof document === 'undefined') return null;
    const doc = document as Document & {
      permissionsPolicy?: { allowsFeature?: (name: string) => boolean };
      featurePolicy?: { allowsFeature?: (name: string) => boolean };
    };
    const policy = doc.permissionsPolicy || doc.featurePolicy;
    if (policy && typeof policy.allowsFeature === 'function') {
      return policy.allowsFeature(featureName);
    }
  } catch {
    return null;
  }
  return null;
}

export async function detectArCapabilities(): Promise<ArCapabilities> {
  const isSecureContext =
    typeof window !== 'undefined' ? window.isSecureContext !== false : true;
  const isInIframe = detectIsInIframe();
  const hasMediaDevices =
    typeof navigator !== 'undefined' &&
    Boolean(navigator.mediaDevices && typeof navigator.mediaDevices.getUserMedia === 'function');
  const policyAllowsCamera = readPermissionsPolicy('camera');
  const policyAllowsXr = readPermissionsPolicy('xr-spatial-tracking');

  const nav = typeof navigator !== 'undefined'
    ? (navigator as Navigator & {
        xr?: { isSessionSupported?: (mode: string) => Promise<boolean> };
        deviceMemory?: number;
      })
    : undefined;

  const hasWebXrApi = Boolean(nav?.xr && typeof nav.xr.isSessionSupported === 'function');
  let supportsImmersiveAr = false;

  if (hasWebXrApi && isSecureContext && policyAllowsXr !== false) {
    try {
      supportsImmersiveAr = Boolean(await nav!.xr!.isSessionSupported!('immersive-ar'));
    } catch {
      supportsImmersiveAr = false;
    }
  }

  const cores = typeof nav?.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : 4;
  const mem = typeof nav?.deviceMemory === 'number' ? nav.deviceMemory : 4;
  const isLowPerformanceDevice = cores <= 2 || mem <= 2;

  return evaluateArCapabilities({
    isSecureContext,
    isInIframe,
    hasMediaDevices,
    policyAllowsCamera,
    policyAllowsXr,
    hasWebXrApi,
    supportsImmersiveAr,
    isLowPerformanceDevice,
  });
}
