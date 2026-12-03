export type LaunchTargetMode = 'new-tab' | 'direct-redirect' | 'api-first';
export type ThemePreference = 'light' | 'dark';

export interface AppSettings {
  autoLaunchMuse: boolean;
  museWebUrl: string;
  launchTargetMode: LaunchTargetMode;
  deviceName: string;
  sessionId: string;
  theme: ThemePreference;
  lowRamMode: boolean;
  lowRamDisableBlur: boolean;
  lowRamReduceMotion: boolean;
  lowRamThrottlePolling: boolean;
  lowRamMaxLogEntries: number;
  lowRamExternalBrowserOnly: boolean;
  githubRepo: string;
  autoCheckUpdates: boolean;
}

export const CURRENT_APP_VERSION = '1.2.0';
export const DEFAULT_MUSE_WEB_URL = 'https://muse.ai';

export function evaluateLowRamDefaults(
  deviceMemoryGb?: number | null,
  hardwareConcurrency?: number | null,
): { recommended: boolean; reason: string } {
  if (typeof deviceMemoryGb === 'number' && deviceMemoryGb > 0 && deviceMemoryGb <= 3) {
    return {
      recommended: true,
      reason: `Detected ${deviceMemoryGb} GB device memory. Low-RAM mode prevents browser tab reloads.`,
    };
  }
  if (
    (deviceMemoryGb === undefined || deviceMemoryGb === null) &&
    typeof hardwareConcurrency === 'number' &&
    hardwareConcurrency > 0 &&
    hardwareConcurrency <= 4
  ) {
    return {
      recommended: true,
      reason: `Detected ${hardwareConcurrency} CPU threads. Reduced background polling is recommended.`,
    };
  }
  return {
    recommended: false,
    reason: 'Standard memory profile detected. Enable manually anytime for lighter battery and RAM usage.',
  };
}

export function createDefaultSettings(
  deviceMemoryGb?: number | null,
  hardwareConcurrency?: number | null,
): AppSettings {
  const lowRamCheck = evaluateLowRamDefaults(deviceMemoryGb, hardwareConcurrency);
  return {
    autoLaunchMuse: false,
    museWebUrl: DEFAULT_MUSE_WEB_URL,
    launchTargetMode: 'new-tab',
    deviceName: 'Phone Companion',
    sessionId: 'default-phone',
    theme: 'light',
    lowRamMode: lowRamCheck.recommended,
    lowRamDisableBlur: lowRamCheck.recommended,
    lowRamReduceMotion: lowRamCheck.recommended,
    lowRamThrottlePolling: lowRamCheck.recommended,
    lowRamMaxLogEntries: lowRamCheck.recommended ? 20 : 100,
    lowRamExternalBrowserOnly: lowRamCheck.recommended,
    githubRepo: '',
    autoCheckUpdates: true,
  };
}

export function compareSemver(current: string, latest: string): number {
  const clean = (v: string) =>
    v
      .trim()
      .replace(/^v/i, '')
      .split('-')[0]
      .split('.')
      .map((part) => Number.parseInt(part, 10) || 0);

  const a = clean(current);
  const b = clean(latest);
  const len = Math.max(a.length, b.length, 3);

  for (let i = 0; i < len; i++) {
    const av = a[i] ?? 0;
    const bv = b[i] ?? 0;
    if (av < bv) return -1;
    if (av > bv) return 1;
  }
  return 0;
}

export function sanitizeMuseUrl(raw: string): string {
  const trimmed = raw.trim();
  if (!trimmed) return DEFAULT_MUSE_WEB_URL;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString().replace(/\/$/, '');
    }
  } catch {
    // Fall back to default Muse URL when invalid
  }
  return DEFAULT_MUSE_WEB_URL;
}
