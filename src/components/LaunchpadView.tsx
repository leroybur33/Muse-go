import React, { useState } from 'react';
import {
  Check,
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  MapPin,
  Mic,
  MicOff,
  Send,
  Smartphone,
  Sparkles,
  Volume2,
} from 'lucide-react';
import { composeMusePromptWithContext } from '../lib/connectors';
import type { BridgeCommand, PhoneTelemetrySnapshot } from '../lib/mcpProtocol';
import type { PairingState } from '../hooks/usePhoneBridge';
import type { AppSettings } from '../lib/settingsStore';
import { PWAInstallButton } from './PWAInstallButton';

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  modelLabel?: string;
  executedTools?: string[];
}

interface LaunchpadViewProps {
  settings: AppSettings;
  telemetry: PhoneTelemetrySnapshot;
  isListeningVoice: boolean;
  sseConnected: boolean;
  pairing: PairingState;
  sharedNotice: string | null;
  onUpdateSettings: (patch: Partial<AppSettings>) => void;
  onSyncTelemetry: () => Promise<void>;
  onRequestGps: () => Promise<{ lat: number; lng: number } | null>;
  onCopyText: (text: string, label?: string) => Promise<boolean>;
  onStartVoice: (onTranscript: (text: string) => void) => boolean;
  onSpeakText: (text: string) => boolean;
  onNavigateTab: (tab: 'connectors' | 'mcp' | 'settings') => void;
}

const FRIENDLY_TOOL_NAMES: Record<string, string> = {
  phone_send_notification: 'Sent phone alert',
  phone_vibrate_pattern: 'Triggered vibration',
  phone_open_intent: 'Opened phone action',
  phone_clipboard_sync: 'Copied to clipboard',
  phone_speak_tts: 'Spoke aloud',
  phone_wake_lock: 'Updated screen wake',
  phone_share_sheet: 'Opened share sheet',
};

export const LaunchpadView: React.FC<LaunchpadViewProps> = ({
  settings,
  telemetry,
  isListeningVoice,
  sseConnected,
  pairing,
  sharedNotice,
  onUpdateSettings,
  onSyncTelemetry,
  onRequestGps,
  onCopyText,
  onStartVoice,
  onSpeakText,
  onNavigateTab,
}) => {
  const [prompt, setPrompt] = useState('');
  const [attachBattery, setAttachBattery] = useState(true);
  const [attachLocation, setAttachLocation] = useState(true);
  const [attachNetwork, setAttachNetwork] = useState(true);
  const [attachClipboard, setAttachClipboard] = useState(false);
  const [attachBluetooth, setAttachBluetooth] = useState(true);
  const [copiedPrompt, setCopiedPrompt] = useState(false);
  const [copiedPairLink, setCopiedPairLink] = useState(false);
  const [showPairWizard, setShowPairWizard] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([]);
  const [apiError, setApiError] = useState<string | null>(null);
  const [imageFailed, setImageFailed] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const connectorUrl = `${origin}/mcp?sessionId=${encodeURIComponent(settings.sessionId)}`;

  const composedPrompt = composeMusePromptWithContext(prompt, telemetry, {
    includeBattery: attachBattery,
    includeLocation: attachLocation,
    includeNetwork: attachNetwork,
    includeClipboard: attachClipboard,
    includeBluetooth: attachBluetooth,
  });

  const openMuseWindow = () => {
    const anchor = document.createElement('a');
    anchor.href = settings.museWebUrl;
    if (settings.launchTargetMode === 'new-tab') {
      anchor.target = '_blank';
      anchor.rel = 'noopener noreferrer';
    }
    anchor.click();
  };

  const handleCopyAndOpenMuse = async () => {
    const payload =
      composedPrompt ||
      composeMusePromptWithContext('Check my paired phone context:', telemetry, {
        includeBattery: true,
        includeLocation: true,
        includeNetwork: true,
        includeClipboard: false,
        includeBluetooth: true,
      });
    await onCopyText(payload, 'Muse Launchpad');
    setCopiedPrompt(true);
    window.setTimeout(() => setCopiedPrompt(false), 2200);
    openMuseWindow();
  };

  const handleOneTapPairMuse = async () => {
    await onCopyText(connectorUrl, 'Muse Web Connector');
    setCopiedPairLink(true);
    setShowPairWizard(true);
    window.setTimeout(() => setCopiedPairLink(false), 2500);
  };

  const sendPrompt = async (rawText: string) => {
    const textToSend = rawText.trim();
    if (!textToSend) {
      setApiError('Enter a message or tap a quick action below.');
      return;
    }

    setApiError(null);
    const userMsg: ChatMessage = {
      id: `u_${Date.now()}`,
      role: 'user',
      content: textToSend,
    };
    const nextHistory = [...chatHistory, userMsg];
    setChatHistory(nextHistory);
    setPrompt('');
    setIsSending(true);

    try {
      const res = await fetch('/api/muse/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: textToSend,
          sessionId: settings.sessionId,
          history: nextHistory.map((m) => ({ role: m.role, content: m.content })),
        }),
      });
      const data = (await res.json()) as {
        reply?: string;
        model?: string;
        mode?: string;
        executedTools?: BridgeCommand[];
        error?: string;
      };
      if (!res.ok) {
        setApiError(data.error || 'Unable to reach Muse bridge.');
      } else {
        const toolLabels = (data.executedTools ?? []).map(
          (t) => FRIENDLY_TOOL_NAMES[t.tool] || t.tool,
        );
        setChatHistory((prev) => [
          ...prev,
          {
            id: `a_${Date.now()}`,
            role: 'assistant',
            content: data.reply || 'Done.',
            modelLabel: data.mode === 'muse-api' ? 'Muse API' : 'MuseLink Companion',
            executedTools: toolLabels,
          },
        ]);
      }
    } catch {
      setApiError('Network error reaching local Muse bridge.');
    } finally {
      setIsSending(false);
    }
  };

  const handleSendToMuseApi = async (e: React.FormEvent) => {
    e.preventDefault();
    await sendPrompt(composedPrompt);
  };

  const batteryText =
    telemetry.batteryLevel !== null
      ? `${Math.round(telemetry.batteryLevel * 100)}%${telemetry.batteryCharging ? ' charging' : ''}`
      : 'Browser limited';

  const locationText =
    telemetry.latitude !== null && telemetry.longitude !== null
      ? `${telemetry.latitude.toFixed(3)}, ${telemetry.longitude.toFixed(3)}`
      : 'Not locked';

  return (
    <div className="space-y-8">
      {sharedNotice && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/60 px-5 py-3.5 text-sm text-blue-950 dark:text-blue-100"
        >
          <span>Shared from phone: {sharedNotice}</span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPrompt(sharedNotice)}
              className="min-h-[40px] rounded-xl bg-blue-600 px-4 py-1.5 text-xs font-medium text-white hover:bg-blue-700"
            >
              Ask Muse About This
            </button>
          </div>
        </div>
      )}

      {/* Hero Split */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch">
        <div className="lg:col-span-7 flex flex-col justify-between rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 sm:p-8">
          <div>
            <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{telemetry.platform}</span>
              <span aria-hidden="true">·</span>
              <span>
                {pairing.paired
                  ? `Paired with ${pairing.clientName || 'Muse Web'}`
                  : sseConnected
                    ? 'Phone Ready'
                    : 'Connecting'}
              </span>
              {settings.lowRamMode && (
                <>
                  <span aria-hidden="true">·</span>
                  <span>Low-RAM Active</span>
                </>
              )}
            </div>

            <h1 className="mt-3 font-display text-3xl sm:text-4xl font-bold tracking-tight text-slate-900 dark:text-white text-balance">
              Use Muse like a native phone app, powered by the web version
            </h1>

            <p className="mt-3 max-w-2xl text-base leading-relaxed text-slate-600 dark:text-slate-300">
              Built for phones that cannot install the official Play Store app. Launch Muse Web in one tap, pair your phone sensors automatically, or ask MuseLink directly to call, text, navigate, notify, and sync your device.
            </p>
          </div>

          <div className="mt-6 pt-6 border-t border-slate-100 dark:border-slate-800 flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void handleCopyAndOpenMuse()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-5 py-3 text-sm font-semibold text-white hover:bg-blue-700 min-h-[44px] whitespace-nowrap transition-colors focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-blue-600"
            >
              {copiedPrompt ? (
                <>
                  <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Opening Muse Web...</span>
                </>
              ) : (
                <>
                  <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>Launch Muse Web</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => void handleOneTapPairMuse()}
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px] whitespace-nowrap transition-colors"
            >
              {copiedPairLink ? (
                <>
                  <Check className="h-4 w-4 text-emerald-600" aria-hidden="true" />
                  <span>Connector Link Copied</span>
                </>
              ) : (
                <>
                  <Link2 className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span>{pairing.paired ? 'Muse Web Paired' : 'Pair with Muse Web'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() => onUpdateSettings({ autoLaunchMuse: !settings.autoLaunchMuse })}
              aria-pressed={settings.autoLaunchMuse}
              className={`inline-flex items-center justify-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-medium min-h-[44px] whitespace-nowrap transition-colors ${
                settings.autoLaunchMuse
                  ? 'border-blue-600 bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300'
                  : 'border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
              }`}
            >
              <Smartphone className="h-4 w-4 shrink-0" aria-hidden="true" />
              <span>{settings.autoLaunchMuse ? 'Auto-Open: On' : 'Auto-Open: Off'}</span>
            </button>

            <PWAInstallButton />
          </div>

          {showPairWizard && (
            <div className="mt-5 rounded-xl border border-blue-200 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 p-4 text-sm text-slate-800 dark:text-slate-100 space-y-2">
              <div className="flex items-center justify-between gap-3">
                <span className="font-semibold">
                  {pairing.paired
                    ? 'Connected! Muse Web is now linked to your phone.'
                    : '2-Step Muse Web Pairing (Link Copied)'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowPairWizard(false)}
                  className="text-xs text-slate-500 hover:text-slate-900 dark:hover:text-white min-h-[32px] px-2"
                >
                  Hide
                </button>
              </div>
              <p className="text-xs text-slate-600 dark:text-slate-300">
                1. Open muse.ai → Settings → Connectors → Add Custom Connector. 2. Paste your copied link — MuseLink detects the connection automatically as soon as Muse connects.
              </p>
              <div className="pt-1">
                <button
                  type="button"
                  onClick={openMuseWindow}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-blue-600 px-3.5 py-2 text-xs font-medium text-white hover:bg-blue-700 min-h-[36px]"
                >
                  <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Open Muse Settings Now</span>
                </button>
              </div>
            </div>
          )}
        </div>

        {/* Right Column Media Frame */}
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden flex flex-col">
          {!imageFailed && !settings.lowRamMode ? (
            <div className="relative flex-1 min-h-[220px]">
              <img
                src="/src/assets/images/hero_phone_bridge_1796277225877.jpg"
                alt="Smartphone hardware bridge connected to MuseLink prism connectors"
                referrerPolicy="no-referrer"
                onError={() => setImageFailed(true)}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-slate-950/20 to-transparent flex flex-col justify-end p-6">
                <p className="text-xs font-medium text-blue-200">
                  {pairing.paired ? 'Paired · Live Muse Web Sync' : `Ready · ${settings.deviceName}`}
                </p>
                <p className="mt-1 font-display text-lg font-semibold text-white">
                  Phone Sensors &amp; Actions Active
                </p>
              </div>
            </div>
          ) : (
            <div className="flex-1 p-6 flex flex-col justify-between bg-slate-100 dark:bg-slate-800/60">
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400">
                  {settings.lowRamMode ? 'Lite Mode Active' : 'Phone Companion'}
                </p>
                <h2 className="mt-2 font-display text-xl font-semibold text-slate-900 dark:text-white">
                  {settings.deviceName}
                </h2>
                <p className="mt-2 text-sm text-slate-600 dark:text-slate-300">
                  Lightweight memory saver is enabled so your phone runs Muse smoothly without background lag.
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigateTab('mcp')}
                className="mt-6 self-start rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 min-h-[44px]"
              >
                Check Pairing Status
              </button>
            </div>
          )}
        </div>
      </section>

      {/* Full-Width 4-Column Telemetry & Quick Hardware Strip */}
      <section aria-label="Live phone telemetry" className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Battery</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {batteryText}
          </p>
          <button
            type="button"
            onClick={() => void onSyncTelemetry()}
            className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[32px]"
          >
            Refresh telemetry
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">GPS Coordinates</p>
          <p className="mt-1 font-mono text-sm sm:text-base font-medium text-slate-900 dark:text-white tabular-nums truncate">
            {locationText}
          </p>
          <button
            type="button"
            onClick={() => void onRequestGps()}
            className="mt-2 inline-flex items-center gap-1 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[32px]"
          >
            <MapPin className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Lock GPS</span>
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Active Connectors</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {telemetry.enabledConnectors.length} enabled
          </p>
          <button
            type="button"
            onClick={() => onNavigateTab('connectors')}
            className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[32px]"
          >
            Manage connectors
          </button>
        </div>

        <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 sm:p-5">
          <p className="text-xs text-slate-500 dark:text-slate-400">Device Profile</p>
          <p className="mt-1 font-display text-xl font-semibold text-slate-900 dark:text-white tabular-nums">
            {telemetry.deviceMemoryGb ? `${telemetry.deviceMemoryGb} GB RAM` : settings.lowRamMode ? 'Low-RAM' : 'Standard'}
          </p>
          <button
            type="button"
            onClick={() => onNavigateTab('settings')}
            className="mt-2 text-xs font-medium text-blue-600 dark:text-blue-400 hover:underline min-h-[32px]"
          >
            RAM &amp; APK settings
          </button>
        </div>
      </section>

      {/* Native-Style Assistant & Context Composer */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-5 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
          <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
            Phone Context Shared with Muse
          </h2>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Automatically included whenever you launch Muse Web or chat below.
          </p>

          <div className="mt-5 space-y-3">
            {[
              { id: 'ctx-bat', label: 'Battery & charging status', checked: attachBattery, set: setAttachBattery },
              { id: 'ctx-gps', label: 'GPS coordinates', checked: attachLocation, set: setAttachLocation },
              { id: 'ctx-net', label: 'Network link & speed', checked: attachNetwork, set: setAttachNetwork },
              { id: 'ctx-ble', label: 'Paired Bluetooth LE device', checked: attachBluetooth, set: setAttachBluetooth },
              { id: 'ctx-clip', label: 'Latest synced clipboard snippet', checked: attachClipboard, set: setAttachClipboard },
            ].map((item) => (
              <label
                key={item.id}
                htmlFor={item.id}
                className="flex items-center justify-between gap-3 py-2 border-b border-slate-100 dark:border-slate-800 last:border-none cursor-pointer min-h-[44px]"
              >
                <span className="text-sm font-medium text-slate-700 dark:text-slate-200">{item.label}</span>
                <input
                  id={item.id}
                  type="checkbox"
                  checked={item.checked}
                  onChange={(e) => item.set(e.target.checked)}
                  className="h-5 w-5 rounded border-slate-300 text-blue-600 focus:ring-blue-600"
                />
              </label>
            ))}
          </div>

          <div className="mt-5 pt-4 border-t border-slate-100 dark:border-slate-800">
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">Live context preview</p>
            <pre className="mt-2 max-h-36 overflow-auto rounded-xl bg-slate-50 dark:bg-slate-950 p-3 text-xs text-slate-700 dark:text-slate-300 whitespace-pre-wrap border border-slate-200 dark:border-slate-800">
              {composedPrompt || 'Type a message on the right to see the context attached.'}
            </pre>
          </div>
        </div>

        <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between">
          <div>
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="font-display text-xl font-semibold text-slate-900 dark:text-white">
                  Muse Native Companion Chat
                </h2>
                <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
                  Ask naturally to buzz your phone, send alerts, navigate Maps, draft texts, or hand off to muse.ai.
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onStartVoice((transcript) =>
                    setPrompt((prev) => (prev ? `${prev} ${transcript}` : transcript)),
                  )
                }
                aria-label={isListeningVoice ? 'Stop voice dictation' : 'Start voice dictation'}
                className={`inline-flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-medium min-h-[44px] whitespace-nowrap shrink-0 ${
                  isListeningVoice
                    ? 'border-red-500 bg-red-50 dark:bg-red-950 text-red-700 dark:text-red-200'
                    : 'border-slate-300 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800'
                }`}
              >
                {isListeningVoice ? (
                  <>
                    <MicOff className="h-4 w-4" aria-hidden="true" />
                    <span>Listening</span>
                  </>
                ) : (
                  <>
                    <Mic className="h-4 w-4" aria-hidden="true" />
                    <span>Voice</span>
                  </>
                )}
              </button>
            </div>

            {/* 1-Tap Native Action Suggestions */}
            <div className="mt-4 flex flex-wrap gap-2">
              {[
                { label: 'Check battery & signal', text: 'Summarize my phone battery and network status' },
                { label: 'Send test alert', text: 'Send a phone notification reminding me MuseLink is ready' },
                { label: 'Buzz phone', text: 'Vibrate my phone with a confirmation pulse' },
              ].map((quick) => (
                <button
                  key={quick.label}
                  type="button"
                  onClick={() => void sendPrompt(quick.text)}
                  disabled={isSending}
                  className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800/70 px-3 py-1.5 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 min-h-[36px]"
                >
                  {quick.label}
                </button>
              ))}
            </div>

            <div className="mt-4 space-y-3 max-h-72 overflow-y-auto pr-1">
              {chatHistory.length === 0 ? (
                <div className="rounded-xl border border-dashed border-slate-200 dark:border-slate-800 p-5 text-sm text-slate-500 dark:text-slate-400">
                  Tap a quick action above or type a message below to control your phone or send directly to Muse Web.
                </div>
              ) : (
                chatHistory.map((msg) => (
                  <div
                    key={msg.id}
                    className={`rounded-xl p-4 text-sm ${
                      msg.role === 'user'
                        ? 'bg-blue-50 dark:bg-blue-950/50 text-slate-900 dark:text-slate-100 ml-6'
                        : 'bg-slate-50 dark:bg-slate-800/70 text-slate-800 dark:text-slate-100 mr-6'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400 mb-1.5">
                      <span>{msg.role === 'user' ? 'You' : msg.modelLabel || 'MuseLink'}</span>
                      {msg.role === 'assistant' && (
                        <button
                          type="button"
                          onClick={() => onSpeakText(msg.content)}
                          aria-label="Read reply aloud"
                          className="inline-flex items-center gap-1 text-blue-600 dark:text-blue-400 hover:underline"
                        >
                          <Volume2 className="h-3.5 w-3.5" aria-hidden="true" />
                          <span>Speak</span>
                        </button>
                      )}
                    </div>
                    <p className="whitespace-pre-wrap leading-relaxed">{msg.content}</p>
                    {msg.executedTools && msg.executedTools.length > 0 && (
                      <div className="mt-2.5 flex items-center gap-1.5 text-xs text-emerald-700 dark:text-emerald-300">
                        <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Phone action: {msg.executedTools.join(' · ')}</span>
                      </div>
                    )}
                  </div>
                ))
              )}
            </div>

            {apiError && (
              <p role="alert" className="mt-3 text-sm text-red-600 dark:text-red-400">
                {apiError}
              </p>
            )}
          </div>

          <form onSubmit={(e) => void handleSendToMuseApi(e)} className="mt-5 space-y-3">
            <label htmlFor="muse-prompt-input" className="sr-only">
              Prompt for Muse
            </label>
            <textarea
              id="muse-prompt-input"
              rows={3}
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              placeholder="Ask Muse to check battery, navigate in Maps, draft a text, or send an alert..."
              className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-3 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus:border-blue-600 focus:outline-none"
            />
            <div className="flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={() => void handleCopyAndOpenMuse()}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px]"
              >
                <Copy className="h-4 w-4" aria-hidden="true" />
                <span>Handoff to Muse Web</span>
              </button>

              <button
                type="submit"
                disabled={isSending}
                className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50 min-h-[44px]"
              >
                <Sparkles className="h-4 w-4" aria-hidden="true" />
                <span>{isSending ? 'Running...' : 'Send to Companion'}</span>
                <Send className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </form>
        </div>
      </section>
    </div>
  );
};
