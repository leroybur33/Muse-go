import React, { useState } from 'react';
import {
  Bluetooth,
  CheckCircle2,
  Clipboard,
  MapPin,
  PhoneCall,
  Plus,
  Search,
  Share2,
  Trash2,
  Vibrate,
  Volume2,
} from 'lucide-react';
import {
  filterConnectors,
  validateCustomPluginInput,
} from '../lib/connectors';
import type {
  ConnectorCategory,
  ConnectorPlugin,
  IntentKind,
} from '../lib/connectors';
import type { BridgeLogEntry } from '../hooks/usePhoneBridge';

interface ConnectorsViewProps {
  plugins: ConnectorPlugin[];
  wakeLockActive: boolean;
  logs: BridgeLogEntry[];
  onTogglePlugin: (id: string) => void;
  onAddCustomPlugin: (plugin: ConnectorPlugin) => void;
  onDeleteCustomPlugin: (id: string) => void;
  onSyncTelemetry: () => Promise<void>;
  onRequestGps: () => Promise<{ lat: number; lng: number } | null>;
  onTriggerVibrate: (preset: 'confirm' | 'pulse' | 'alert' | 'sos') => boolean;
  onSendNotification: (title: string, body: string) => Promise<boolean>;
  onToggleWakeLock: () => Promise<boolean>;
  onReadClipboard: () => Promise<string | null>;
  onSharePayload: (title: string, text: string, url?: string) => Promise<boolean>;
  onScanBluetooth: () => Promise<string | null>;
  onPickContact: () => Promise<string | null>;
  onSpeakText: (text: string) => boolean;
  onLaunchIntent: (kind: IntentKind, target: string, message?: string) => string | null;
}

const CATEGORIES: Array<{ id: ConnectorCategory; label: string }> = [
  { id: 'all', label: 'All Plugins' },
  { id: 'hardware', label: 'Hardware' },
  { id: 'os-intent', label: 'OS Intents' },
  { id: 'media', label: 'Voice & Media' },
  { id: 'custom', label: 'Custom' },
];

export const ConnectorsView: React.FC<ConnectorsViewProps> = ({
  plugins,
  wakeLockActive,
  logs,
  onTogglePlugin,
  onAddCustomPlugin,
  onDeleteCustomPlugin,
  onSyncTelemetry,
  onRequestGps,
  onTriggerVibrate,
  onSendNotification,
  onToggleWakeLock,
  onReadClipboard,
  onSharePayload,
  onScanBluetooth,
  onPickContact,
  onSpeakText,
  onLaunchIntent,
}) => {
  const [category, setCategory] = useState<ConnectorCategory>('all');
  const [searchQuery, setSearchQuery] = useState('');
  const [intentKind, setIntentKind] = useState<IntentKind>('sms');
  const [intentTarget, setIntentTarget] = useState('');
  const [intentMessage, setIntentMessage] = useState('');
  const [intentStatus, setIntentStatus] = useState<string | null>(null);

  const [showCustomForm, setShowCustomForm] = useState(false);
  const [showTechnical, setShowTechnical] = useState(false);
  const [customName, setCustomName] = useState('');
  const [customSummary, setCustomSummary] = useState('');
  const [customUrl, setCustomUrl] = useState('');
  const [customError, setCustomError] = useState<string | null>(null);

  const visiblePlugins = filterConnectors(plugins, category, searchQuery);

  const handleTestConnector = async (plugin: ConnectorPlugin) => {
    switch (plugin.id) {
      case 'battery-network':
        await onSyncTelemetry();
        break;
      case 'geolocation-maps':
        await onRequestGps();
        break;
      case 'haptics-engine':
        onTriggerVibrate('pulse');
        break;
      case 'web-share-target':
        await onSharePayload('MuseLink Bridge', 'Connected via MuseLink phone connector.');
        break;
      case 'clipboard-bridge':
        await onReadClipboard();
        break;
      case 'contacts-telephony':
        await onPickContact();
        break;
      case 'notifications-wakelock':
        await onSendNotification('MuseLink Connector', 'Phone push alert bridge is active.');
        break;
      case 'web-bluetooth':
        await onScanBluetooth();
        break;
      case 'voice-camera':
        onSpeakText('MuseLink phone voice bridge is ready.');
        break;
      default:
        if (plugin.endpointUrl) {
          onLaunchIntent('url', plugin.endpointUrl);
        }
    }
  };

  const handleSeamlessToggle = async (plugin: ConnectorPlugin) => {
    const enabling = !plugin.enabled;
    onTogglePlugin(plugin.id);
    if (enabling) {
      if (plugin.id === 'notifications-wakelock') {
        await onSendNotification('MuseLink Connected', 'Alerts are now enabled for Muse.');
      } else if (plugin.id === 'geolocation-maps') {
        await onRequestGps();
      } else if (plugin.id === 'haptics-engine') {
        onTriggerVibrate('confirm');
      } else if (plugin.id === 'battery-network') {
        await onSyncTelemetry();
      }
    }
  };

  const handleRunIntent = (e: React.FormEvent) => {
    e.preventDefault();
    const uri = onLaunchIntent(intentKind, intentTarget, intentMessage);
    if (uri) {
      setIntentStatus(`Opened intent: ${uri}`);
    } else {
      setIntentStatus('Enter a valid target for the selected phone action.');
    }
  };

  const handleCreateCustom = (e: React.FormEvent) => {
    e.preventDefault();
    const check = validateCustomPluginInput({
      name: customName,
      summary: customSummary,
      endpointUrl: customUrl,
    });
    if (!check.valid) {
      setCustomError(check.error);
      return;
    }

    const newPlugin: ConnectorPlugin = {
      id: `custom-${Date.now()}`,
      name: customName.trim(),
      category: 'custom',
      summary: customSummary.trim(),
      capabilityHint: 'Custom Webhook / Deep-Link',
      mcpTool: 'phone_open_intent',
      enabled: true,
      isCustom: true,
      endpointUrl: customUrl.trim(),
    };
    onAddCustomPlugin(newPlugin);
    setCustomName('');
    setCustomSummary('');
    setCustomUrl('');
    setCustomError(null);
    setShowCustomForm(false);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Phone Connectors &amp; Plugins
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Turn on any phone feature below so Muse can use it automatically just like the native app.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setShowTechnical((prev) => !prev)}
            className="rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px] whitespace-nowrap"
          >
            {showTechnical ? 'Simple View' : 'Technical Details'}
          </button>
          <button
            type="button"
            onClick={() => setShowCustomForm((prev) => !prev)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 min-h-[44px] whitespace-nowrap"
          >
            <Plus className="h-4 w-4" aria-hidden="true" />
            <span>{showCustomForm ? 'Close Plugin Form' : 'Add Custom Plugin'}</span>
          </button>
        </div>
      </div>

      {showCustomForm && (
        <form
          onSubmit={handleCreateCustom}
          className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Create Custom Phone Connector
          </h2>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div>
              <label
                htmlFor="custom-plugin-name"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Plugin Name
              </label>
              <input
                id="custom-plugin-name"
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder="Home Assistant Trigger"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
            <div>
              <label
                htmlFor="custom-plugin-url"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Endpoint or Deep-Link URL
              </label>
              <input
                id="custom-plugin-url"
                type="url"
                value={customUrl}
                onChange={(e) => setCustomUrl(e.target.value)}
                placeholder="https://example.com/webhook"
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
              />
            </div>
          </div>

          <div>
            <label
              htmlFor="custom-plugin-summary"
              className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
            >
              Description
            </label>
            <input
              id="custom-plugin-summary"
              type="text"
              value={customSummary}
              onChange={(e) => setCustomSummary(e.target.value)}
              placeholder="Triggers phone automation or webhook from Muse"
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100"
            />
          </div>

          {customError && (
            <p role="alert" className="text-sm text-red-600 dark:text-red-400">
              {customError}
            </p>
          )}

          <div className="flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={() => setShowCustomForm(false)}
              className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 min-h-[44px]"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="rounded-xl bg-slate-900 dark:bg-blue-600 px-5 py-2 text-sm font-semibold text-white min-h-[44px]"
            >
              Save Plugin
            </button>
          </div>
        </form>
      )}

      {/* Filter Tabs + Search */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-1.5 rounded-xl bg-slate-100 dark:bg-slate-900 p-1 border border-slate-200 dark:border-slate-800">
          {CATEGORIES.map((cat) => (
            <button
              key={cat.id}
              type="button"
              onClick={() => setCategory(cat.id)}
              className={`rounded-lg px-3.5 py-2 text-xs font-medium whitespace-nowrap min-h-[38px] transition-colors ${
                category === cat.id
                  ? 'bg-white dark:bg-slate-800 text-slate-900 dark:text-white shadow-xs'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {cat.label}
            </button>
          ))}
        </div>

        <div className="relative w-full md:w-72">
          <Search
            className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400"
            aria-hidden="true"
          />
          <label htmlFor="connector-search" className="sr-only">
            Search phone connectors
          </label>
          <input
            id="connector-search"
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filter plugins..."
            className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 pl-10 pr-4 py-2.5 text-sm text-slate-900 dark:text-slate-100"
          />
        </div>
      </div>

      {/* Connectors Grid */}
      {visiblePlugins.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-300 dark:border-slate-700 p-8 text-center">
          <p className="text-sm font-medium text-slate-700 dark:text-slate-200">
            No plugins match your current filter.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory('all');
              setSearchQuery('');
            }}
            className="mt-3 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
          >
            Reset Filters
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {visiblePlugins.map((plugin) => (
            <article
              key={plugin.id}
              className="flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5"
            >
              <div>
                <div className="flex items-start justify-between gap-3">
                  <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                    {plugin.name}
                  </h2>
                  <button
                    type="button"
                    role="switch"
                    aria-checked={plugin.enabled}
                    aria-label={`Toggle ${plugin.name}`}
                    onClick={() => void handleSeamlessToggle(plugin)}
                    className={`shrink-0 rounded-lg px-2.5 py-1 text-xs font-medium min-h-[32px] transition-colors ${
                      plugin.enabled
                        ? 'bg-emerald-50 dark:bg-emerald-950 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800'
                        : 'bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 border border-slate-200 dark:border-slate-700'
                    }`}
                  >
                    {plugin.enabled ? 'Connected' : 'Off'}
                  </button>
                </div>

                {showTechnical && (
                  <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                    {plugin.capabilityHint} · <span className="font-mono">{plugin.mcpTool}</span>
                  </p>
                )}

                <p className="mt-3 text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                  {plugin.summary}
                </p>
              </div>

              <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => void handleTestConnector(plugin)}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3.5 py-2 text-xs font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px]"
                >
                  <CheckCircle2 className="h-3.5 w-3.5 text-blue-600 dark:text-blue-400" aria-hidden="true" />
                  <span>Test on Device</span>
                </button>

                {plugin.id === 'notifications-wakelock' && (
                  <button
                    type="button"
                    onClick={() => void onToggleWakeLock()}
                    className="text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[40px] px-2"
                  >
                    {wakeLockActive ? 'Release Wake Lock' : 'Keep Screen Awake'}
                  </button>
                )}

                {plugin.isCustom && (
                  <button
                    type="button"
                    onClick={() => onDeleteCustomPlugin(plugin.id)}
                    aria-label={`Delete '${plugin.name}'`}
                    className="inline-flex items-center justify-center rounded-xl p-2 text-slate-500 hover:text-red-600 hover:bg-red-50 dark:hover:bg-red-950/50 min-h-[40px] min-w-[40px]"
                  >
                    <Trash2 className="h-4 w-4" aria-hidden="true" />
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      {/* Direct Android Intent & Hardware Quick Actions */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <form
          onSubmit={handleRunIntent}
          className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <div>
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Android Intent &amp; Deep-Link Bridge
            </h2>
            <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
              Launch native phone dialer, SMS compose, email, or Maps navigation directly from MuseLink or Muse MCP calls.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
              <label
                htmlFor="intent-kind"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Action Type
              </label>
              <select
                id="intent-kind"
                value={intentKind}
                onChange={(e) => setIntentKind(e.target.value as IntentKind)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
              >
                <option value="sms">SMS Draft</option>
                <option value="dial">Phone Dialer</option>
                <option value="maps">Maps Navigation</option>
                <option value="email">Email Compose</option>
                <option value="url">Web URL</option>
              </select>
            </div>

            <div className="sm:col-span-2">
              <label
                htmlFor="intent-target"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Target (Phone, Address, or URL)
              </label>
              <input
                id="intent-target"
                type="text"
                value={intentTarget}
                onChange={(e) => setIntentTarget(e.target.value)}
                placeholder={intentKind === 'maps' ? 'Golden Gate Bridge' : '+15550199'}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
              />
            </div>
          </div>

          {(intentKind === 'sms' || intentKind === 'email') && (
            <div>
              <label
                htmlFor="intent-message"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1"
              >
                Pre-filled Message Body
              </label>
              <input
                id="intent-message"
                type="text"
                value={intentMessage}
                onChange={(e) => setIntentMessage(e.target.value)}
                placeholder="Drafted via MuseLink..."
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm text-slate-900 dark:text-slate-100 min-h-[44px]"
              />
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => onTriggerVibrate('confirm')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
              >
                <Vibrate className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Haptic Tap</span>
              </button>
              <button
                type="button"
                onClick={() => void onScanBluetooth()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
              >
                <Bluetooth className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Pair BLE</span>
              </button>
              <button
                type="button"
                onClick={() => void onRequestGps()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
              >
                <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
                <span>GPS</span>
              </button>
              <button
                type="button"
                onClick={() => void onReadClipboard()}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
              >
                <Clipboard className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Clipboard</span>
              </button>
              <button
                type="button"
                onClick={() => void onSharePayload('MuseLink', 'Check out my Muse phone connector.')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
              >
                <Share2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Share</span>
              </button>
              <button
                type="button"
                onClick={() => onSpeakText('MuseLink audio connector active.')}
                className="inline-flex items-center gap-1.5 rounded-xl border border-slate-300 dark:border-slate-700 px-3 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 min-h-[40px]"
              >
                <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Speak</span>
              </button>
            </div>

            <button
              type="submit"
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-blue-600 px-4 py-2.5 text-sm font-medium text-white min-h-[44px]"
            >
              <PhoneCall className="h-4 w-4" aria-hidden="true" />
              <span>Run Phone Intent</span>
            </button>
          </div>

          {intentStatus && (
            <p role="status" className="text-xs font-mono text-slate-600 dark:text-slate-300">
              {intentStatus}
            </p>
          )}
        </form>

        {/* Device Execution Log */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Device Connector Log
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Recent hardware events and permission results
          </p>

          <div className="mt-4 space-y-2 max-h-64 overflow-y-auto">
            {logs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                Tap "Test on Device" on any connector to verify phone hardware integration.
              </p>
            ) : (
              logs.map((entry) => (
                <div
                  key={entry.id}
                  className="border-b border-slate-100 dark:border-slate-800 pb-2 text-xs last:border-none"
                >
                  <div className="flex items-center justify-between text-slate-500 dark:text-slate-400">
                    <span className="font-medium text-slate-800 dark:text-slate-200">{entry.source}</span>
                    <span className="font-mono tabular-nums">{entry.timestamp}</span>
                  </div>
                  <p className="mt-0.5 text-slate-600 dark:text-slate-300">{entry.message}</p>
                </div>
              ))
            )}
          </div>
        </div>
      </section>
    </div>
  );
};
