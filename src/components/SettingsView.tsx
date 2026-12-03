import React, { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Cpu,
  Download,
  ExternalLink,
  Moon,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Sun,
} from 'lucide-react';
import {
  CURRENT_APP_VERSION,
  evaluateLowRamDefaults,
} from '../lib/settingsStore';
import type { AppSettings, LaunchTargetMode } from '../lib/settingsStore';
import { PWAInstallButton } from './PWAInstallButton';

interface VersionCheckPayload {
  currentVersion: string;
  latestVersion: string;
  updateAvailable: boolean;
  apkDownloadUrl: string | null;
  apkSizeBytes: number | null;
  releasePageUrl: string | null;
  releaseNotes: string;
  source: 'github-release' | 'local-apk' | 'ci-ready';
  checkError: string | null;
  androidCompat: {
    minSdk: number;
    targetSdk: number;
    playUnlocked: boolean;
    universalAbi: boolean;
    selfUpdaterEnabled: boolean;
  };
  checkedAt: string;
}

interface SettingsViewProps {
  settings: AppSettings;
  deviceMemoryGb: number | null;
  cpuCores: number | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onResetSettings: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  settings,
  deviceMemoryGb,
  cpuCores,
  onUpdateSettings,
  onResetSettings,
}) => {
  const [updateInfo, setUpdateInfo] = useState<VersionCheckPayload | null>(null);
  const [isCheckingUpdate, setIsCheckingUpdate] = useState(false);
  const [updateError, setUpdateError] = useState<string | null>(null);
  const [iconFailed, setIconFailed] = useState(false);
  const [showSideloadDrawer, setShowSideloadDrawer] = useState(false);

  const lowRamAdvice = evaluateLowRamDefaults(deviceMemoryGb, cpuCores);

  const checkForUpdates = async () => {
    setIsCheckingUpdate(true);
    setUpdateError(null);
    try {
      const qs = settings.githubRepo.trim()
        ? `?repo=${encodeURIComponent(settings.githubRepo.trim())}`
        : '';
      const res = await fetch(`/api/app/version${qs}`);
      if (!res.ok) {
        throw new Error(`Update check returned HTTP ${res.status}`);
      }
      const data = (await res.json()) as VersionCheckPayload;
      setUpdateInfo(data);
    } catch (err) {
      setUpdateError(err instanceof Error ? err.message : 'Unable to check for updates.');
    } finally {
      setIsCheckingUpdate(false);
    }
  };

  useEffect(() => {
    if (settings.autoCheckUpdates) {
      void checkForUpdates();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const toggleLowRamMaster = (enabled: boolean) => {
    onUpdateSettings({
      lowRamMode: enabled,
      lowRamDisableBlur: enabled,
      lowRamReduceMotion: enabled,
      lowRamThrottlePolling: enabled,
      lowRamMaxLogEntries: enabled ? 20 : 100,
      lowRamExternalBrowserOnly: enabled,
    });
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Settings &amp; Device Optimization
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Configure Muse launch behavior, Low-RAM device mode, and Play-unlocked Android APK updates.
          </p>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() =>
              onUpdateSettings({ theme: settings.theme === 'dark' ? 'light' : 'dark' })
            }
            className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 min-h-[44px]"
          >
            {settings.theme === 'dark' ? (
              <>
                <Sun className="h-4 w-4" aria-hidden="true" />
                <span>Light Theme</span>
              </>
            ) : (
              <>
                <Moon className="h-4 w-4" aria-hidden="true" />
                <span>Dark Theme</span>
              </>
            )}
          </button>

          <button
            type="button"
            onClick={onResetSettings}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
          >
            Reset Defaults
          </button>
        </div>
      </div>

      {/* Section 1: Muse Launch & Pairing */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div>
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Muse Launch &amp; Pairing
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Choose how MuseLink opens Muse on startup and how your phone identifies on the MCP bridge.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-muse-url"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Muse Web Portal URL
            </label>
            <input
              id="settings-muse-url"
              type="url"
              value={settings.museWebUrl}
              onChange={(e) => onUpdateSettings({ museWebUrl: e.target.value })}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
            />
          </div>

          <div>
            <label
              htmlFor="settings-launch-mode"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Launch Behavior
            </label>
            <select
              id="settings-launch-mode"
              value={settings.launchTargetMode}
              onChange={(e) =>
                onUpdateSettings({ launchTargetMode: e.target.value as LaunchTargetMode })
              }
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
            >
              <option value="new-tab">Open Muse Web in Companion Tab</option>
              <option value="direct-redirect">Redirect Straight to Muse Web</option>
              <option value="api-first">Stay in MuseLink Hub + API Console</option>
            </select>
          </div>

          <div>
            <label
              htmlFor="settings-device-name"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Device Name
            </label>
            <input
              id="settings-device-name"
              type="text"
              value={settings.deviceName}
              onChange={(e) => onUpdateSettings({ deviceName: e.target.value })}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
            />
          </div>

          <div>
            <label
              htmlFor="settings-session-id"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              MCP Bridge Session ID
            </label>
            <input
              id="settings-session-id"
              type="text"
              value={settings.sessionId}
              onChange={(e) => onUpdateSettings({ sessionId: e.target.value })}
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 min-h-[44px]"
            />
          </div>
        </div>

        <label
          htmlFor="setting-autolaunch"
          className="flex items-center justify-between gap-4 pt-3 border-t border-slate-100 dark:border-slate-800 cursor-pointer min-h-[48px]"
        >
          <div>
            <span className="text-sm font-medium text-slate-900 dark:text-white">
              Open Muse automatically on app launch
            </span>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Automatically launches {settings.museWebUrl} when opening MuseLink on your phone.
            </p>
          </div>
          <input
            id="setting-autolaunch"
            type="checkbox"
            checked={settings.autoLaunchMuse}
            onChange={(e) => onUpdateSettings({ autoLaunchMuse: e.target.checked })}
            className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
          />
        </label>
      </section>

      {/* Section 2: Low-RAM Device Optimization */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-start gap-3">
            <Cpu className="h-5 w-5 text-blue-600 dark:text-blue-400 mt-0.5 shrink-0" aria-hidden="true" />
            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Low-RAM Device Mode
              </h2>
              <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                {lowRamAdvice.reason}
              </p>
            </div>
          </div>

          <button
            type="button"
            role="switch"
            aria-checked={settings.lowRamMode}
            onClick={() => toggleLowRamMaster(!settings.lowRamMode)}
            className={`rounded-xl px-4 py-2.5 text-sm font-semibold min-h-[44px] whitespace-nowrap shrink-0 transition-colors ${
              settings.lowRamMode
                ? 'bg-emerald-600 text-white hover:bg-emerald-700'
                : 'border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-800 dark:text-slate-100'
            }`}
          >
            {settings.lowRamMode ? 'Low-RAM Mode: Enabled' : 'Enable Low-RAM Mode'}
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-4 border-t border-slate-100 dark:border-slate-800">
          {[
            {
              id: 'lowram-blur',
              title: 'Disable backdrop blur & rich hero images',
              desc: 'Prevents GPU frame drops on 1 GB – 3 GB RAM phones.',
              checked: settings.lowRamDisableBlur,
              onChange: (val: boolean) => onUpdateSettings({ lowRamDisableBlur: val }),
            },
            {
              id: 'lowram-motion',
              title: 'Reduce animations & transitions',
              desc: 'Sets instant UI transitions to lower CPU wakeups.',
              checked: settings.lowRamReduceMotion,
              onChange: (val: boolean) => onUpdateSettings({ lowRamReduceMotion: val }),
            },
            {
              id: 'lowram-polling',
              title: 'Throttle telemetry sync to 30s intervals',
              desc: 'Cuts background battery and memory allocation by 70%.',
              checked: settings.lowRamThrottlePolling,
              onChange: (val: boolean) => onUpdateSettings({ lowRamThrottlePolling: val }),
            },
            {
              id: 'lowram-ext',
              title: 'Launch Muse in external browser tab',
              desc: 'Avoids holding two WebViews in memory simultaneously.',
              checked: settings.lowRamExternalBrowserOnly,
              onChange: (val: boolean) => onUpdateSettings({ lowRamExternalBrowserOnly: val }),
            },
          ].map((item) => (
            <label
              key={item.id}
              htmlFor={item.id}
              className="flex items-start justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 p-4 cursor-pointer min-h-[64px]"
            >
              <div>
                <span className="text-sm font-medium text-slate-900 dark:text-white">{item.title}</span>
                <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">{item.desc}</p>
              </div>
              <input
                id={item.id}
                type="checkbox"
                checked={item.checked}
                onChange={(e) => item.onChange(e.target.checked)}
                className="h-5 w-5 mt-0.5 rounded border-slate-300 text-blue-600 focus:ring-blue-600 shrink-0"
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
          <label
            htmlFor="lowram-log-cap"
            className="text-sm font-medium text-slate-700 dark:text-slate-300"
          >
            Event Log Memory Cap
          </label>
          <select
            id="lowram-log-cap"
            value={settings.lowRamMaxLogEntries}
            onChange={(e) =>
              onUpdateSettings({ lowRamMaxLogEntries: Number.parseInt(e.target.value, 10) })
            }
            className="rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2 text-sm font-mono text-slate-900 dark:text-slate-100 min-h-[44px]"
          >
            <option value={10}>10 entries (Ultra-Lite)</option>
            <option value={20}>20 entries (Low-RAM)</option>
            <option value={50}>50 entries (Balanced)</option>
            <option value={100}>100 entries (Standard)</option>
          </select>
        </div>
      </section>

      {/* Section 3: Sideload Android APK, Download & Auto-Updater */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div className="flex items-center gap-4">
            {!iconFailed ? (
              <img
                src="/src/assets/images/muselink_app_icon_1796277224848.jpg"
                alt="MuseLink Android App Icon"
                referrerPolicy="no-referrer"
                onError={() => setIconFailed(true)}
                className="h-14 w-14 rounded-2xl object-cover border border-slate-200 dark:border-slate-700 shrink-0"
              />
            ) : (
              <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-blue-600 text-white shrink-0">
                <Smartphone className="h-7 w-7" aria-hidden="true" />
              </div>
            )}

            <div>
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Sideload Android APK &amp; Auto-Updater
              </h2>
              <p className="mt-0.5 text-xs text-slate-500 dark:text-slate-400 font-mono tabular-nums">
                Installed v{CURRENT_APP_VERSION} · Android 7–16+ (SDK 24–35) · Play-Unlocked Universal APK
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            {updateInfo?.apkDownloadUrl ? (
              <a
                href={updateInfo.apkDownloadUrl}
                download="muselink-latest.apk"
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 min-h-[44px] whitespace-nowrap"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download APK (v{updateInfo.latestVersion})</span>
              </a>
            ) : (
              <button
                type="button"
                onClick={() => setShowSideloadDrawer((prev) => !prev)}
                className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 min-h-[44px] whitespace-nowrap"
              >
                <Download className="h-4 w-4" aria-hidden="true" />
                <span>Download &amp; Sideload APK</span>
              </button>
            )}

            <PWAInstallButton compact />

            <button
              type="button"
              onClick={() => void checkForUpdates()}
              disabled={isCheckingUpdate}
              className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
            >
              <RefreshCw
                className={`h-4 w-4 ${isCheckingUpdate ? 'animate-spin' : ''}`}
                aria-hidden="true"
              />
              <span>{isCheckingUpdate ? 'Checking...' : 'Check for Updates'}</span>
            </button>
          </div>
        </div>

        {showSideloadDrawer && !updateInfo?.apkDownloadUrl && (
          <div className="rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4 space-y-3 text-sm text-slate-800 dark:text-slate-100">
            <div className="flex items-center justify-between gap-3">
              <span className="font-semibold">
                Sideload APK &amp; Instant Android Install
              </span>
              <button
                type="button"
                onClick={() => setShowSideloadDrawer(false)}
                className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white min-h-[32px] px-2"
              >
                Close
              </button>
            </div>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              1. <strong>From GitHub Releases (Full Capacitor APK):</strong> Enter your <span className="font-mono">owner/repo</span> below and tap Check for Updates. Every push automatically compiles a signed Play-unlocked <span className="font-mono">muselink-latest.apk</span> via <span className="font-mono">.github/workflows/build-android-apk.yml</span>, turning the button above into a direct 1-tap <span className="font-mono">.apk</span> download.
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              2. <strong>Instant Android WebAPK (No GitHub needed):</strong> On Android Chrome, tap the browser menu (⋮) → <strong>Install app</strong> (or use the Install App button) to compile a standalone signed Android app directly onto your home screen without Play Store access.
            </p>
            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              3. <strong>Android 14–16 Sideload Permission:</strong> When opening a downloaded <span className="font-mono">.apk</span>, allow <em>Install unknown apps</em> for your browser or Files app when prompted.
            </p>
          </div>
        )}

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            <label
              htmlFor="settings-github-repo"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              GitHub Releases Repository (owner/repo)
            </label>
            <input
              id="settings-github-repo"
              type="text"
              value={settings.githubRepo}
              onChange={(e) => onUpdateSettings({ githubRepo: e.target.value })}
              placeholder="username/muselink-android"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 min-h-[44px]"
            />
          </div>

          <label
            htmlFor="settings-autoupdate"
            className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 px-4 py-3 cursor-pointer min-h-[44px]"
          >
            <span className="text-sm font-medium text-slate-800 dark:text-slate-200">
              Auto-check APK updates on launch
            </span>
            <input
              id="settings-autoupdate"
              type="checkbox"
              checked={settings.autoCheckUpdates}
              onChange={(e) => onUpdateSettings({ autoCheckUpdates: e.target.checked })}
              className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
            />
          </label>
        </div>

        {updateError && (
          <p role="alert" className="text-sm text-red-600 dark:text-red-400">
            {updateError}
          </p>
        )}

        {updateInfo && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2 text-sm font-medium text-slate-900 dark:text-white">
                <CheckCircle2 className="h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                <span>
                  {updateInfo.updateAvailable
                    ? `New APK v${updateInfo.latestVersion} ready to install`
                    : `Up to date · v${updateInfo.latestVersion}`}
                </span>
              </div>

              <span className="text-xs font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                Checked {new Date(updateInfo.checkedAt).toLocaleTimeString()}
              </span>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300">{updateInfo.releaseNotes}</p>

            {updateInfo.checkError && (
              <p className="text-xs text-amber-700 dark:text-amber-300">{updateInfo.checkError}</p>
            )}

            <div className="flex flex-wrap items-center gap-3 pt-1">
              {updateInfo.apkDownloadUrl ? (
                <a
                  href={updateInfo.apkDownloadUrl}
                  download="muselink-latest.apk"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 min-h-[44px]"
                >
                  <Download className="h-4 w-4" aria-hidden="true" />
                  <span>Download &amp; Install APK</span>
                </a>
              ) : updateInfo.releasePageUrl ? (
                <a
                  href={updateInfo.releasePageUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-semibold text-white hover:bg-blue-700 min-h-[44px]"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden="true" />
                  <span>Open GitHub APK Releases</span>
                </a>
              ) : null}
            </div>
          </div>
        )}

        <div className="flex items-start gap-3 pt-2 text-xs text-slate-500 dark:text-slate-400">
          <ShieldCheck className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
          <p>
            Play-Unlocked Android configuration included: universal ABI APK signing, targetSdk 35 (Android 15/16 ready), REQUEST_INSTALL_PACKAGES self-updater permission, and automated Capacitor CI build pipeline.
          </p>
        </div>
      </section>
    </div>
  );
};
