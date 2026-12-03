import { useCallback, useEffect, useMemo, useState } from 'react';
import { MotionConfig } from 'motion/react';
import { ConnectorsView } from './components/ConnectorsView';
import { LaunchpadView } from './components/LaunchpadView';
import { McpBridgeView } from './components/McpBridgeView';
import { OfflineIndicator } from './components/OfflineIndicator';
import { SettingsView } from './components/SettingsView';
import { TopNav } from './components/TopNav';
import type { ActiveTab } from './components/TopNav';
import { usePhoneBridge } from './hooks/usePhoneBridge';
import { DEFAULT_CONNECTORS } from './lib/connectors';
import type { ConnectorPlugin } from './lib/connectors';
import { createDefaultSettings, sanitizeMuseUrl } from './lib/settingsStore';
import type { AppSettings } from './lib/settingsStore';

const SETTINGS_STORAGE_KEY = 'muselink_settings_v1';
const PLUGINS_STORAGE_KEY = 'muselink_plugins_v1';

function loadInitialSettings(): AppSettings {
  const nav =
    typeof navigator !== 'undefined'
      ? (navigator as unknown as { deviceMemory?: number; hardwareConcurrency?: number })
      : {};
  const defaults = createDefaultSettings(nav.deviceMemory ?? null, nav.hardwareConcurrency ?? null);
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<AppSettings>;
    const rawUrl = parsed.museWebUrl === 'https://muse.meta.ai' ? defaults.museWebUrl : (parsed.museWebUrl ?? defaults.museWebUrl);
    return {
      ...defaults,
      ...parsed,
      museWebUrl: sanitizeMuseUrl(rawUrl),
    };
  } catch {
    return defaults;
  }
}

function loadInitialPlugins(): ConnectorPlugin[] {
  try {
    const raw = localStorage.getItem(PLUGINS_STORAGE_KEY);
    if (!raw) return DEFAULT_CONNECTORS;
    const parsed = JSON.parse(raw) as ConnectorPlugin[];
    if (!Array.isArray(parsed) || parsed.length === 0) return DEFAULT_CONNECTORS;
    return parsed;
  } catch {
    return DEFAULT_CONNECTORS;
  }
}

export default function App() {
  const [activeTab, setActiveTab] = useState<ActiveTab>('launchpad');
  const [settings, setSettings] = useState<AppSettings>(() => loadInitialSettings());
  const [plugins, setPlugins] = useState<ConnectorPlugin[]>(() => loadInitialPlugins());
  const [sharedNotice, setSharedNotice] = useState<string | null>(null);
  const [autoLaunchPending, setAutoLaunchPending] = useState(false);

  const enabledConnectorIds = useMemo(
    () => plugins.filter((p) => p.enabled).map((p) => p.id),
    [plugins],
  );

  const bridge = usePhoneBridge(settings, enabledConnectorIds);

  // Sync theme and Low-RAM document attributes
  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('dark', settings.theme === 'dark');
    root.setAttribute('data-low-ram-blur', settings.lowRamDisableBlur ? 'true' : 'false');
    root.setAttribute('data-low-ram-motion', settings.lowRamReduceMotion ? 'true' : 'false');
    try {
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(settings));
    } catch {
      // Ignore storage quota issues
    }
  }, [settings]);

  useEffect(() => {
    try {
      localStorage.setItem(PLUGINS_STORAGE_KEY, JSON.stringify(plugins));
    } catch {
      // Ignore storage quota issues
    }
  }, [plugins]);

  // Parse URL params for Android Share Target & autostart
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedParts = [
      params.get('shared_title'),
      params.get('shared_text'),
      params.get('shared_url'),
    ]
      .filter((part): part is string => Boolean(part && part.trim()))
      .map((part) => part.trim());

    if (sharedParts.length > 0) {
      setSharedNotice(sharedParts.join(' — '));
    }

    const autostartSkipped = params.get('autostart') === '1';
    const alreadyLaunched = sessionStorage.getItem('muselink_launched') === '1';

    if (settings.autoLaunchMuse && !autostartSkipped && !alreadyLaunched && settings.launchTargetMode !== 'api-first') {
      setAutoLaunchPending(true);
      const timer = window.setTimeout(() => {
        sessionStorage.setItem('muselink_launched', '1');
        setAutoLaunchPending(false);
        const anchor = document.createElement('a');
        anchor.href = settings.museWebUrl;
        if (settings.launchTargetMode === 'new-tab') {
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
        }
        anchor.click();
      }, 1500);
      return () => window.clearTimeout(timer);
    }
  }, [settings.autoLaunchMuse, settings.launchTargetMode, settings.museWebUrl]);

  const handleUpdateSettings = useCallback((patch: Partial<AppSettings>) => {
    setSettings((prev) => ({
      ...prev,
      ...patch,
      museWebUrl:
        patch.museWebUrl !== undefined ? sanitizeMuseUrl(patch.museWebUrl) : prev.museWebUrl,
    }));
  }, []);

  const handleResetSettings = useCallback(() => {
    const nav = navigator as unknown as {
      deviceMemory?: number;
      hardwareConcurrency?: number;
    };
    setSettings(createDefaultSettings(nav.deviceMemory ?? null, nav.hardwareConcurrency ?? null));
  }, []);

  const handleTogglePlugin = useCallback((id: string) => {
    setPlugins((prev) =>
      prev.map((plugin) =>
        plugin.id === id ? { ...plugin, enabled: !plugin.enabled } : plugin,
      ),
    );
  }, []);

  const handleAddCustomPlugin = useCallback((plugin: ConnectorPlugin) => {
    setPlugins((prev) => [plugin, ...prev]);
  }, []);

  const handleDeleteCustomPlugin = useCallback((id: string) => {
    setPlugins((prev) => prev.filter((p) => p.id !== id));
  }, []);

  return (
    <MotionConfig reducedMotion={settings.lowRamReduceMotion ? 'always' : 'user'}>
      <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-24 md:pb-8">
        <TopNav
          activeTab={activeTab}
          onSelectTab={setActiveTab}
          museWebUrl={settings.museWebUrl}
        />

        <main className="mx-auto w-full max-w-7xl flex-1 px-4 sm:px-6 py-6 sm:py-8">
          {autoLaunchPending && (
            <div
              role="status"
              className="mb-6 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/70 px-5 py-3.5 text-sm text-blue-950 dark:text-blue-100"
            >
              <span>Opening {settings.museWebUrl} automatically...</span>
              <button
                type="button"
                onClick={() => {
                  sessionStorage.setItem('muselink_launched', '1');
                  setAutoLaunchPending(false);
                }}
                className="rounded-xl border border-blue-300 dark:border-blue-700 bg-white dark:bg-slate-900 px-3.5 py-1.5 text-xs font-medium text-blue-900 dark:text-blue-100 min-h-[36px]"
              >
                Cancel Auto-Open
              </button>
            </div>
          )}

          {activeTab === 'launchpad' && (
            <LaunchpadView
              settings={settings}
              telemetry={bridge.telemetry}
              isListeningVoice={bridge.isListeningVoice}
              sseConnected={bridge.sseConnected}
              pairing={bridge.pairing}
              sharedNotice={sharedNotice}
              onUpdateSettings={handleUpdateSettings}
              onSyncTelemetry={bridge.collectAndSyncTelemetry}
              onRequestGps={bridge.requestGeolocation}
              onCopyText={bridge.writeClipboard}
              onStartVoice={bridge.startVoiceDictation}
              onSpeakText={bridge.speakText}
              onNavigateTab={setActiveTab}
            />
          )}

          {activeTab === 'connectors' && (
            <ConnectorsView
              plugins={plugins}
              wakeLockActive={bridge.wakeLockActive}
              logs={bridge.logs}
              onTogglePlugin={handleTogglePlugin}
              onAddCustomPlugin={handleAddCustomPlugin}
              onDeleteCustomPlugin={handleDeleteCustomPlugin}
              onSyncTelemetry={bridge.collectAndSyncTelemetry}
              onRequestGps={bridge.requestGeolocation}
              onTriggerVibrate={bridge.triggerVibrate}
              onSendNotification={bridge.sendNotification}
              onToggleWakeLock={bridge.toggleWakeLock}
              onReadClipboard={bridge.readClipboard}
              onSharePayload={bridge.sharePayload}
              onScanBluetooth={bridge.scanBluetooth}
              onPickContact={bridge.pickContact}
              onSpeakText={bridge.speakText}
              onLaunchIntent={bridge.launchIntent}
            />
          )}

          {activeTab === 'mcp' && (
            <McpBridgeView
              settings={settings}
              sseConnected={bridge.sseConnected}
              pairing={bridge.pairing}
              logs={bridge.logs}
              onCopyText={bridge.writeClipboard}
            />
          )}

          {activeTab === 'settings' && (
            <SettingsView
              settings={settings}
              deviceMemoryGb={bridge.telemetry.deviceMemoryGb}
              cpuCores={bridge.telemetry.cpuCores}
              onUpdateSettings={handleUpdateSettings}
              onResetSettings={handleResetSettings}
            />
          )}
        </main>

        <footer className="hidden md:block border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950 py-5">
          <div className="mx-auto flex max-w-7xl items-center justify-between px-6 text-xs text-slate-500 dark:text-slate-400">
            <span>MuseLink · Muse Companion &amp; Phone MCP Bridge</span>
            <div className="flex items-center gap-5">
              <button
                type="button"
                onClick={() => setActiveTab('mcp')}
                className="hover:text-slate-900 dark:hover:text-slate-200"
              >
                MCP Endpoint
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('settings')}
                className="hover:text-slate-900 dark:hover:text-slate-200"
              >
                Low-RAM &amp; APK Updates
              </button>
            </div>
          </div>
        </footer>

        <OfflineIndicator />
      </div>
    </MotionConfig>
  );
}
