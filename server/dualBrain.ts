import type {
  ActiveBrain,
  BrainProviderHealth,
  BrainSwitchEvent,
  BrainUiStatus,
  DualBrainStatus,
  GeminiDiagnostics,
  GeminiFailureKind,
} from '../src/types/robot.ts';
import { resolveBackupBrainConfig, type BackupBrainConfig } from './backupBrain.ts';

export interface DualBrainControllerOptions {
  primaryModel?: string;
  minSwitchDwellMs?: number;
  quotaCooldownMs?: number;
  transientCooldownMs?: number;
  authCooldownMs?: number;
  backupCooldownMs?: number;
  maxProbeBackoffMs?: number;
  requestTimeoutMs?: number;
  now?: () => number;
  isPrimaryConfigured?: () => boolean;
  getBackupConfig?: () => BackupBrainConfig;
  probePrimary?: (force?: boolean) => Promise<void>;
}

export interface DualBrainExecutionResult<T> {
  result: T;
  source: 'gemini' | 'backup';
  brainProvider: string;
  brainLabel: string;
  model: string;
  failoverUsed: boolean;
  failoverReason?: string;
}

export function classifyFailureReason(err: unknown): {
  kind: GeminiFailureKind;
  label: string;
} {
  const anyErr = err as { status?: number; statusCode?: number; name?: string; message?: string; code?: string };
  const name = anyErr?.name || '';
  const msg = anyErr?.message || '';
  const code = anyErr?.status ?? anyErr?.statusCode;

  if (name === 'AbortError' || anyErr?.code === 'ABORTED_BY_USER') {
    return { kind: 'abort', label: 'Aborted by user' };
  }
  if (code === 400 && !/response_format|model/i.test(msg)) {
    return { kind: 'bad_request', label: msg || 'Invalid request' };
  }
  if (code === 429 || /RESOURCE_EXHAUSTED|quota exceeded|rate limit|too many requests/i.test(msg)) {
    const clean = msg.replace(/\s+/g, ' ').trim();
    const isDaily = /per[\s_]*day|daily|free[\s_]*tier|requests per day/i.test(clean);
    return {
      kind: 'quota',
      label: clean
        ? `${isDaily ? 'Daily quota exhausted (429)' : 'Rate limit (429)'}: ${clean.slice(0, 180)}`
        : 'Gemini rate limit / quota exhausted (429)',
    };
  }
  if (
    code === 401 ||
    code === 403 ||
    /PERMISSION_DENIED|API_KEY_INVALID|not configured|AUTH_ERROR/i.test(msg)
  ) {
    const clean = msg.replace(/\s+/g, ' ').trim();
    return {
      kind: 'auth',
      label: clean
        ? `Gemini API access denied (${code || 401}): ${clean.slice(0, 150)}`
        : 'Gemini API key missing or unauthorized',
    };
  }
  if (
    code === 404 ||
    /NOT_FOUND|is not found for API version|model.*not.*found/i.test(msg)
  ) {
    const clean = msg.replace(/\s+/g, ' ').trim();
    return {
      kind: 'model',
      label: clean
        ? `Gemini model unavailable (404): ${clean.slice(0, 150)}`
        : 'Gemini model unavailable (404)',
    };
  }
  if (code === 503 || /high demand|overloaded/i.test(msg)) {
    const clean = msg.replace(/\s+/g, ' ').trim();
    return {
      kind: 'service',
      label: clean
        ? `Gemini server busy (503): ${clean.slice(0, 180)}`
        : 'Gemini model temporarily experiencing high demand (503)',
    };
  }
  if (code === 408 || code === 504 || /ETIMEDOUT|timed out|timeout/i.test(msg)) {
    return { kind: 'timeout', label: 'Gemini request timed out' };
  }
  if (
    /ECONNREFUSED|ENOTFOUND|ECONNRESET|fetch failed|network|unable to reach/i.test(msg)
  ) {
    return { kind: 'network', label: 'Gemini connection failure' };
  }
  return {
    kind: 'service',
    label: msg ? `Gemini API error (${code || 'unknown'}): ${msg.slice(0, 180)}` : 'Gemini service unavailable',
  };
}

export class DualBrainController {
  private activeBrain: ActiveBrain = 'primary';
  private primaryModel: string;
  private readonly minSwitchDwellMs: number;
  private readonly quotaCooldownMs: number;
  private readonly transientCooldownMs: number;
  private readonly authCooldownMs: number;
  private readonly backupCooldownMs: number;
  private readonly maxProbeBackoffMs: number;
  private readonly requestTimeoutMs: number;
  private readonly now: () => number;
  private readonly isPrimaryConfiguredFn: () => boolean;
  private readonly getBackupConfigFn: () => BackupBrainConfig;
  private probePrimaryFn?: (force?: boolean) => Promise<void>;

  private primaryHealth = {
    state: 'checking' as BrainProviderHealth['state'],
    verifiedWorking: false,
    lastSuccessAt: undefined as number | undefined,
    lastErrorAt: undefined as number | undefined,
    lastErrorReason: undefined as string | undefined,
    lastFailureKind: undefined as GeminiFailureKind | undefined,
    lastProbeAt: undefined as number | undefined,
    consecutiveFailures: 0,
    cooldownUntil: 0,
    nextRecoveryProbeAt: 0,
  };

  private backupHealth = {
    state: 'online' as BrainProviderHealth['state'],
    verifiedWorking: false,
    lastSuccessAt: undefined as number | undefined,
    lastErrorAt: undefined as number | undefined,
    lastErrorReason: undefined as string | undefined,
    consecutiveFailures: 0,
    cooldownUntil: 0,
  };

  private lastSwitchAt: number | undefined;
  private lastSwitchReason: string | undefined;
  private recentSwitches: BrainSwitchEvent[] = [];
  private inFlightProbe: Promise<boolean> | null = null;

  constructor(options?: DualBrainControllerOptions) {
    this.primaryModel = options?.primaryModel || 'gemini-3.5-flash-lite';
    this.minSwitchDwellMs = options?.minSwitchDwellMs ?? 35_000;
    this.quotaCooldownMs = options?.quotaCooldownMs ?? 60_000;
    this.transientCooldownMs = options?.transientCooldownMs ?? 30_000;
    this.authCooldownMs = options?.authCooldownMs ?? 90_000;
    this.backupCooldownMs = options?.backupCooldownMs ?? 30_000;
    this.maxProbeBackoffMs = options?.maxProbeBackoffMs ?? 120_000;
    this.requestTimeoutMs = options?.requestTimeoutMs ?? 22_000;
    this.now = options?.now ?? (() => Date.now());
    this.isPrimaryConfiguredFn =
      options?.isPrimaryConfigured ?? (() => Boolean(process.env.GEMINI_API_KEY?.trim()));
    this.getBackupConfigFn = options?.getBackupConfig ?? (() => resolveBackupBrainConfig());
    this.probePrimaryFn = options?.probePrimary;
  }

  setPrimaryProbe(probeFn: (force?: boolean) => Promise<void>) {
    this.probePrimaryFn = probeFn;
  }

  setPrimaryModel(model: string) {
    if (model) {
      this.primaryModel = model;
    }
  }

  private recordSwitch(to: ActiveBrain, reason: string) {
    const from = this.activeBrain;
    if (from === to) return;
    const ts = this.now();
    this.activeBrain = to;
    this.lastSwitchAt = ts;
    this.lastSwitchReason = reason;
    this.recentSwitches = [
      { from, to, reason, timestamp: ts },
      ...this.recentSwitches,
    ].slice(0, 12);
  }

  recordPrimarySuccess(model?: string) {
    if (model) this.primaryModel = model;
    const ts = this.now();
    const wasDegraded = this.activeBrain !== 'primary';
    this.primaryHealth = {
      state: 'online',
      verifiedWorking: true,
      lastSuccessAt: ts,
      lastErrorAt: this.primaryHealth.lastErrorAt,
      lastErrorReason: undefined,
      lastFailureKind: undefined,
      lastProbeAt: ts,
      consecutiveFailures: 0,
      cooldownUntil: 0,
      nextRecoveryProbeAt: 0,
    };
    if (wasDegraded) {
      this.recordSwitch('primary', 'Primary Brain (Gemini) recovered and passed live API verification.');
    }
  }

  recordPrimaryFailure(err: unknown) {
    const info = classifyFailureReason(err);
    const ts = this.now();
    const failures = this.primaryHealth.consecutiveFailures + 1;
    const baseCooldown =
      info.kind === 'quota'
        ? this.quotaCooldownMs
        : info.kind === 'auth'
          ? this.authCooldownMs
          : this.transientCooldownMs;
    const backoff = Math.min(this.maxProbeBackoffMs, baseCooldown * Math.min(failures, 3));

    this.primaryHealth = {
      ...this.primaryHealth,
      state: info.kind === 'auth' || failures >= 2 ? 'offline' : 'degraded',
      verifiedWorking: false,
      lastErrorAt: ts,
      lastErrorReason: info.label,
      lastFailureKind: info.kind,
      lastProbeAt: ts,
      consecutiveFailures: failures,
      cooldownUntil: ts + baseCooldown,
      nextRecoveryProbeAt: ts + Math.max(this.minSwitchDwellMs, backoff),
    };
    return info;
  }

  recordBackupSuccess() {
    const ts = this.now();
    this.backupHealth = {
      state: 'online',
      verifiedWorking: true,
      lastSuccessAt: ts,
      lastErrorAt: this.backupHealth.lastErrorAt,
      lastErrorReason: undefined,
      consecutiveFailures: 0,
      cooldownUntil: 0,
    };
  }

  recordBackupFailure(err: unknown) {
    const ts = this.now();
    const msg = err instanceof Error ? err.message : 'Backup Brain request failed';
    this.backupHealth = {
      ...this.backupHealth,
      state: 'offline',
      verifiedWorking: false,
      lastErrorAt: ts,
      lastErrorReason: msg.slice(0, 140),
      consecutiveFailures: this.backupHealth.consecutiveFailures + 1,
      cooldownUntil: ts + this.backupCooldownMs,
    };
  }

  getStatus(): DualBrainStatus {
    const ts = this.now();
    const primaryConfigured = this.isPrimaryConfiguredFn();
    const backupCfg = this.getBackupConfigFn();
    const isProbing = this.inFlightProbe !== null;

    const primaryCooldownSec =
      this.primaryHealth.cooldownUntil > ts
        ? Math.ceil((this.primaryHealth.cooldownUntil - ts) / 1000)
        : 0;
    const backupCooldownSec =
      this.backupHealth.cooldownUntil > ts
        ? Math.ceil((this.backupHealth.cooldownUntil - ts) / 1000)
        : 0;

    let effectiveActive = this.activeBrain;
    if (!primaryConfigured && effectiveActive === 'primary') {
      effectiveActive = backupCfg.configured ? 'backup' : 'local';
    }

    const verifiedWorking =
      primaryConfigured &&
      Boolean(this.primaryHealth.lastSuccessAt) &&
      this.primaryHealth.consecutiveFailures === 0 &&
      primaryCooldownSec === 0;

    const primaryState: BrainProviderHealth['state'] = !primaryConfigured
      ? 'unconfigured'
      : isProbing
        ? 'checking'
        : verifiedWorking
          ? 'online'
          : primaryCooldownSec > 0 || this.primaryHealth.consecutiveFailures > 0
            ? this.primaryHealth.state === 'offline'
              ? 'offline'
              : 'degraded'
            : 'checking';

    const failureKind =
      this.primaryHealth.lastFailureKind &&
      this.primaryHealth.lastFailureKind !== 'abort' &&
      this.primaryHealth.lastFailureKind !== 'bad_request'
        ? this.primaryHealth.lastFailureKind
        : undefined;

    let uiState: BrainUiStatus;
    let uiLabel: DualBrainStatus['uiLabel'];
    if (!primaryConfigured) {
      uiState = 'gemini_unavailable';
      uiLabel = 'Gemini Unavailable';
    } else if (isProbing) {
      uiState = 'gemini_reconnecting';
      uiLabel = 'Gemini Reconnecting';
    } else if (effectiveActive === 'primary' && verifiedWorking) {
      uiState = 'gemini_primary';
      uiLabel = 'Gemini Primary';
    } else if (effectiveActive === 'primary' && !this.primaryHealth.lastErrorAt && primaryCooldownSec === 0) {
      // Configured and not yet failed, but NEVER claim Gemini Primary until a real Gemini request succeeds
      uiState = 'gemini_reconnecting';
      uiLabel = 'Gemini Reconnecting';
    } else if (failureKind === 'quota') {
      uiState = 'gemini_quota_exhausted';
      uiLabel = 'Gemini Quota Exhausted';
    } else {
      uiState = 'gemini_unavailable';
      uiLabel = 'Gemini Unavailable';
    }

    const diagnostics: GeminiDiagnostics = {
      apiKeyConfigured: primaryConfigured,
      backendConnected: true,
      modelAvailable: !primaryConfigured
        ? false
        : verifiedWorking
          ? true
          : failureKind === 'model'
            ? false
            : null,
      quotaStatus: !primaryConfigured
        ? 'unknown'
        : failureKind === 'quota' && (primaryCooldownSec > 0 || !verifiedWorking)
          ? 'exceeded'
          : verifiedWorking
            ? 'ok'
            : 'unknown',
      timeoutMs: this.requestTimeoutMs,
      verifiedByRealRequest: verifiedWorking,
      checkedModel: verifiedWorking ? this.primaryModel : undefined,
      lastCheckedAt: this.primaryHealth.lastProbeAt ?? this.primaryHealth.lastSuccessAt ?? this.primaryHealth.lastErrorAt,
      ...(failureKind && !verifiedWorking ? { failureKind } : {}),
      detail: !primaryConfigured
        ? 'GEMINI_API_KEY is not configured. Add your API key in Settings > Secrets.'
        : isProbing
          ? `Verifying live Gemini API request (${this.primaryModel})...`
          : verifiedWorking
            ? `Verified by live Gemini API response on ${this.primaryModel}.`
            : failureKind === 'quota'
              ? 'Gemini API quota exhausted. Wait briefly or connect a billing-enabled Google Cloud API tier in Settings > Secrets for higher limits, then click Retry Gemini.'
              : this.primaryHealth.lastErrorReason ||
                'Awaiting live Gemini API verification before marking Gemini Primary.',
    };

    const activeBrainLabel =
      effectiveActive === 'primary'
        ? verifiedWorking
          ? `Google Gemini (${this.primaryModel})`
          : 'Google Gemini (Verifying)'
        : effectiveActive === 'backup'
          ? backupCfg.label
          : failureKind === 'quota'
            ? 'Gemini Quota Exhausted'
            : 'Gemini Unavailable';

    return {
      activeBrain: effectiveActive,
      activeBrainLabel,
      uiState,
      uiLabel,
      isReconnecting: uiState === 'gemini_reconnecting',
      failoverActive: effectiveActive !== 'primary',
      lastSwitchAt: this.lastSwitchAt,
      lastSwitchReason: this.lastSwitchReason,
      primary: {
        configured: primaryConfigured,
        provider: 'google-gemini',
        label: 'Google Gemini',
        model: this.primaryModel,
        state: primaryState,
        verifiedWorking,
        lastSuccessAt: this.primaryHealth.lastSuccessAt,
        lastErrorAt: this.primaryHealth.lastErrorAt,
        lastErrorReason: this.primaryHealth.lastErrorReason,
        lastFailureKind: this.primaryHealth.lastFailureKind,
        cooldownRemainingSeconds: primaryCooldownSec,
      },
      backup: {
        configured: backupCfg.configured,
        provider: backupCfg.provider,
        label: backupCfg.label,
        model: backupCfg.model,
        state: !backupCfg.configured
          ? 'unconfigured'
          : backupCooldownSec > 0
            ? 'offline'
            : this.backupHealth.state,
        verifiedWorking: Boolean(this.backupHealth.lastSuccessAt && backupCfg.configured && backupCooldownSec === 0),
        lastSuccessAt: this.backupHealth.lastSuccessAt,
        lastErrorAt: this.backupHealth.lastErrorAt,
        lastErrorReason: backupCfg.configError || this.backupHealth.lastErrorReason,
        cooldownRemainingSeconds: backupCooldownSec,
      },
      diagnostics,
      recentSwitches: this.recentSwitches,
    };
  }

  /**
   * Probes Gemini recovery when Primary has been degraded/offline OR never yet verified.
   * Honors anti-flapping dwell window unless `force` is explicitly true.
   */
  async attemptPrimaryRecovery(options?: { force?: boolean }): Promise<boolean> {
    if (!this.probePrimaryFn || !this.isPrimaryConfiguredFn()) {
      if (!this.isPrimaryConfiguredFn()) {
        this.primaryHealth.verifiedWorking = false;
        this.primaryHealth.state = 'unconfigured';
      }
      return false;
    }
    if (
      this.activeBrain === 'primary' &&
      this.primaryHealth.verifiedWorking &&
      this.primaryHealth.state === 'online' &&
      !options?.force
    ) {
      return true;
    }

    const ts = this.now();
    if (!options?.force) {
      if (this.lastSwitchAt && ts - this.lastSwitchAt < this.minSwitchDwellMs) {
        return false;
      }
      if (ts < this.primaryHealth.nextRecoveryProbeAt) {
        return false;
      }
    } else {
      // Explicit retry clears stale cooldown locks immediately
      this.primaryHealth.cooldownUntil = 0;
      this.primaryHealth.nextRecoveryProbeAt = 0;
    }

    if (this.inFlightProbe) {
      return this.inFlightProbe;
    }

    this.primaryHealth.state = 'checking';
    const forceFlag = Boolean(options?.force);
    const probeTimeoutMs = Math.min(Math.max(this.requestTimeoutMs, 10_000), 22_000);
    this.inFlightProbe = (async () => {
      let timeoutHandle: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          this.probePrimaryFn!(forceFlag),
          new Promise<never>((_, reject) => {
            timeoutHandle = setTimeout(() => {
              reject(
                Object.assign(
                  new Error(`Gemini verification probe timed out after ${Math.round(probeTimeoutMs / 1000)}s.`),
                  { status: 504 },
                ),
              );
            }, probeTimeoutMs);
          }),
        ]);
        // Ensure verifiedWorking becomes true even for injected test probes that resolve void without calling recordPrimarySuccess
        this.recordPrimarySuccess(this.primaryModel);
        return true;
      } catch (err) {
        const info = this.recordPrimaryFailure(err);
        const backupCfg = this.getBackupConfigFn();
        if (this.activeBrain === 'primary') {
          this.recordSwitch(
            backupCfg.configured ? 'backup' : 'local',
            info.label,
          );
        }
        return false;
      } finally {
        if (timeoutHandle) clearTimeout(timeoutHandle);
        this.inFlightProbe = null;
      }
    })();

    return this.inFlightProbe;
  }

  /**
   * Executes a request on the active brain with permanent Gemini-first priority,
   * automatic failover on real failure/quota, and automatic recovery back to Gemini.
   */
  async execute<T>(params: {
    runPrimary: () => Promise<{ result: T; model: string }>;
    runBackup: (config: BackupBrainConfig) => Promise<{
      result: T;
      model: string;
      provider: string;
      label: string;
    }>;
    forceRetry?: boolean;
  }): Promise<DualBrainExecutionResult<T>> {
    const ts = this.now();
    const primaryConfigured = this.isPrimaryConfiguredFn();
    const backupCfg = this.getBackupConfigFn();
    const backupAvailable = backupCfg.configured && this.backupHealth.cooldownUntil <= ts;

    if (params.forceRetry) {
      this.primaryHealth.cooldownUntil = 0;
      this.primaryHealth.nextRecoveryProbeAt = 0;
    }

    // 1. If in failover/local state and Primary is configured, recover back to Gemini as soon as eligible
    if (this.activeBrain !== 'primary' && primaryConfigured) {
      if (params.forceRetry) {
        if (this.probePrimaryFn) {
          await this.attemptPrimaryRecovery({ force: true });
        } else {
          this.recordSwitch('primary', 'Manual Retry Gemini requested.');
        }
      } else if (
        this.probePrimaryFn &&
        (!this.lastSwitchAt || ts - this.lastSwitchAt >= this.minSwitchDwellMs) &&
        ts >= this.primaryHealth.nextRecoveryProbeAt
      ) {
        await this.attemptPrimaryRecovery({ force: false });
      } else if (
        !this.probePrimaryFn &&
        (!this.lastSwitchAt || ts - this.lastSwitchAt >= this.minSwitchDwellMs) &&
        ts >= this.primaryHealth.cooldownUntil
      ) {
        // Without a probe function, re-open primary path once cooldown expires
        this.recordSwitch('primary', 'Gemini cooldown elapsed; attempting Primary Brain.');
      }
    }

    // 2. Permanent Primary Brain: Google Gemini
    if (this.activeBrain === 'primary' && primaryConfigured) {
      try {
        const primaryRes = await params.runPrimary();
        this.recordPrimarySuccess(primaryRes.model);
        return {
          result: primaryRes.result,
          source: 'gemini',
          brainProvider: 'google-gemini',
          brainLabel: 'Google Gemini',
          model: primaryRes.model,
          failoverUsed: false,
        };
      } catch (err) {
        const info = this.recordPrimaryFailure(err);
        if (info.kind === 'abort' || info.kind === 'bad_request') {
          throw err;
        }

        if (!backupAvailable) {
          this.recordSwitch('local', `${info.label} (no Backup Brain available)`);
          throw err;
        }

        this.recordSwitch('backup', info.label);
        try {
          const backupRes = await params.runBackup(backupCfg);
          this.recordBackupSuccess();
          return {
            result: backupRes.result,
            source: 'backup',
            brainProvider: backupRes.provider,
            brainLabel: backupRes.label,
            model: backupRes.model,
            failoverUsed: true,
            failoverReason: info.label,
          };
        } catch (backupErr) {
          this.recordBackupFailure(backupErr);
          this.recordSwitch('local', 'Both Primary (Gemini) and Backup Brain unavailable');
          throw err;
        }
      }
    }

    // 3. Primary is unavailable or cooling down -> run on Backup Brain
    if (backupAvailable) {
      if (this.activeBrain !== 'backup') {
        this.recordSwitch(
          'backup',
          !primaryConfigured
            ? 'Gemini API key not configured -> Backup Brain active'
            : this.primaryHealth.lastErrorReason || 'Gemini in cooldown -> Backup Brain active',
        );
      }
      try {
        const backupRes = await params.runBackup(backupCfg);
        this.recordBackupSuccess();
        return {
          result: backupRes.result,
          source: 'backup',
          brainProvider: backupRes.provider,
          brainLabel: backupRes.label,
          model: backupRes.model,
          failoverUsed: false,
        };
      } catch (backupErr) {
        this.recordBackupFailure(backupErr);
        // Last resort check: if Gemini is configured & cooldown elapsed, try Primary once
        if (primaryConfigured && ts >= this.primaryHealth.cooldownUntil) {
          try {
            const primaryRes = await params.runPrimary();
            this.recordPrimarySuccess(primaryRes.model);
            return {
              result: primaryRes.result,
              source: 'gemini',
              brainProvider: 'google-gemini',
              brainLabel: 'Google Gemini',
              model: primaryRes.model,
              failoverUsed: true,
              failoverReason: 'Backup Brain failed -> Gemini recovered',
            };
          } catch (primaryErr) {
            this.recordPrimaryFailure(primaryErr);
            this.recordSwitch('local', 'Primary and Backup Brains unavailable');
            throw primaryErr;
          }
        }
        this.recordSwitch('local', 'Backup Brain unavailable while Gemini is cooling down');
        throw backupErr;
      }
    }

    // 4. Both brains unavailable
    this.recordSwitch(
      'local',
      !primaryConfigured && !backupCfg.configured
        ? 'Neither Gemini nor Backup Brain is configured'
        : this.primaryHealth.lastErrorReason || 'Primary and Backup Brains in cooldown',
    );
    throw Object.assign(
      new Error(
        this.primaryHealth.lastErrorReason ||
          this.backupHealth.lastErrorReason ||
          'AI services are temporarily unavailable.',
      ),
      { status: 503, code: 'SERVER_ERROR' },
    );
  }
}
