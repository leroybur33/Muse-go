import { useCallback, useEffect, useRef, useState } from 'react';
import { buildAndroidIntentUri } from '../lib/connectors';
import type { IntentKind } from '../lib/connectors';
import type { BridgeCommand, PhoneTelemetrySnapshot } from '../lib/mcpProtocol';
import { createDefaultTelemetry } from '../lib/mcpProtocol';
import type { AppSettings } from '../lib/settingsStore';

export interface BridgeLogEntry {
  id: string;
  timestamp: string;
  source: string;
  message: string;
  kind: 'info' | 'success' | 'warning';
}

export interface PairingState {
  paired: boolean;
  pairedAt: string | null;
  clientName: string | null;
}

interface BatteryManagerLike {
  level: number;
  charging: boolean;
  addEventListener?: (type: string, listener: () => void) => void;
  removeEventListener?: (type: string, listener: () => void) => void;
}

interface NetworkInfoLike {
  effectiveType?: string;
  downlink?: number;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((event: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function usePhoneBridge(settings: AppSettings, enabledConnectorIds: string[]) {
  const [telemetry, setTelemetry] = useState<PhoneTelemetrySnapshot>(() => ({
    ...createDefaultTelemetry(settings.sessionId),
    deviceName: settings.deviceName,
    enabledConnectors: enabledConnectorIds,
    lowRamMode: settings.lowRamMode,
  }));
  const [sseConnected, setSseConnected] = useState(false);
  const [pairing, setPairing] = useState<PairingState>({
    paired: false,
    pairedAt: null,
    clientName: null,
  });
  const [wakeLockActive, setWakeLockActive] = useState(false);
  const [isListeningVoice, setIsListeningVoice] = useState(false);
  const [logs, setLogs] = useState<BridgeLogEntry[]>([]);
  const wakeLockRef = useRef<{ release: () => Promise<void> } | null>(null);
  const recognitionRef = useRef<SpeechRecognitionLike | null>(null);

  const appendLog = useCallback(
    (source: string, message: string, kind: BridgeLogEntry['kind'] = 'info') => {
      const entry: BridgeLogEntry = {
        id: `log_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        timestamp: new Date().toLocaleTimeString([], { hour12: false }),
        source,
        message,
        kind,
      };
      setLogs((prev) => [entry, ...prev].slice(0, settings.lowRamMaxLogEntries));
    },
    [settings.lowRamMaxLogEntries],
  );

  // Sync live hardware telemetry to local state + server bridge
  const collectAndSyncTelemetry = useCallback(async () => {
    const nav = navigator as unknown as {
      getBattery?: () => Promise<BatteryManagerLike>;
      connection?: NetworkInfoLike;
      deviceMemory?: number;
      hardwareConcurrency?: number;
      userAgent: string;
      onLine: boolean;
    };

    let batteryLevel: number | null = null;
    let batteryCharging: boolean | null = null;
    if (typeof nav.getBattery === 'function') {
      try {
        const bat = await nav.getBattery();
        batteryLevel = bat.level;
        batteryCharging = bat.charging;
      } catch {
        // Ignore blocked battery API
      }
    }

    const platform = /android/i.test(nav.userAgent)
      ? 'Android Device'
      : /iphone|ipad/i.test(nav.userAgent)
        ? 'iOS Device'
        : 'Desktop / Web Bridge';

    setTelemetry((prev) => {
      const next: PhoneTelemetrySnapshot = {
        ...prev,
        sessionId: settings.sessionId,
        deviceName: settings.deviceName,
        updatedAt: new Date().toISOString(),
        platform,
        batteryLevel,
        batteryCharging,
        networkType: nav.connection?.effectiveType ?? null,
        downlinkMbps: typeof nav.connection?.downlink === 'number' ? nav.connection.downlink : null,
        online: nav.onLine,
        deviceMemoryGb: typeof nav.deviceMemory === 'number' ? nav.deviceMemory : null,
        cpuCores: typeof nav.hardwareConcurrency === 'number' ? nav.hardwareConcurrency : null,
        enabledConnectors: enabledConnectorIds,
        lowRamMode: settings.lowRamMode,
      };

      fetch('/api/phone/telemetry', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(next),
      }).catch(() => {
        // Offline or server unavailable; local telemetry still remains current
      });

      return next;
    });
  }, [settings.sessionId, settings.deviceName, settings.lowRamMode, enabledConnectorIds]);

  useEffect(() => {
    void collectAndSyncTelemetry();
    const intervalMs = settings.lowRamThrottlePolling ? 30000 : 8000;
    const timer = window.setInterval(() => {
      void collectAndSyncTelemetry();
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [collectAndSyncTelemetry, settings.lowRamThrottlePolling]);

  // Real hardware actions
  const triggerVibrate = useCallback(
    (preset: 'confirm' | 'pulse' | 'alert' | 'sos') => {
      const patterns: Record<typeof preset, number[]> = {
        confirm: [60],
        pulse: [100, 60, 100],
        alert: [180, 80, 180, 80, 260],
        sos: [100, 50, 100, 50, 100, 150, 300, 50, 300, 50, 300],
      };
      if ('vibrate' in navigator && typeof navigator.vibrate === 'function') {
        const ok = navigator.vibrate(patterns[preset]);
        appendLog('Haptics', `Triggered "${preset}" vibration pattern (${ok ? 'active' : 'queued'}).`, 'success');
        return true;
      }
      appendLog('Haptics', 'Vibration API unavailable on this desktop browser; supported on Android PWA & APK.', 'warning');
      return false;
    },
    [appendLog],
  );

  const sendNotification = useCallback(
    async (title: string, body: string) => {
      if (typeof Notification === 'undefined') {
        appendLog('Notifications', 'Notification API is not supported in this browser.', 'warning');
        return false;
      }
      let perm = Notification.permission;
      if (perm === 'default') {
        perm = await Notification.requestPermission();
      }
      if (perm !== 'granted') {
        appendLog('Notifications', 'Notification permission was not granted.', 'warning');
        return false;
      }
      try {
        if ('serviceWorker' in navigator) {
          const reg = await navigator.serviceWorker.getRegistration();
          if (reg) {
            await reg.showNotification(title, {
              body,
              icon: '/pwa-192x192.png',
              badge: '/pwa-192x192.png',
            });
            appendLog('Notifications', `Sent system notification: "${title}".`, 'success');
            return true;
          }
        }
        new Notification(title, { body, icon: '/pwa-192x192.png' });
        appendLog('Notifications', `Sent notification: "${title}".`, 'success');
        return true;
      } catch {
        appendLog('Notifications', 'Unable to dispatch notification in current browser context.', 'warning');
        return false;
      }
    },
    [appendLog],
  );

  const requestGeolocation = useCallback(async () => {
    if (!('geolocation' in navigator)) {
      appendLog('GPS', 'Geolocation API not supported.', 'warning');
      return null;
    }
    return new Promise<{ lat: number; lng: number } | null>((resolve) => {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const coords = { lat: pos.coords.latitude, lng: pos.coords.longitude };
          setTelemetry((prev) => ({
            ...prev,
            latitude: coords.lat,
            longitude: coords.lng,
            updatedAt: new Date().toISOString(),
          }));
          appendLog(
            'GPS',
            `Locked coordinates: ${coords.lat.toFixed(5)}, ${coords.lng.toFixed(5)}`,
            'success',
          );
          resolve(coords);
        },
        (err) => {
          appendLog('GPS', `Location access skipped: ${err.message}`, 'warning');
          resolve(null);
        },
        { enableHighAccuracy: !settings.lowRamMode, timeout: 8000 },
      );
    });
  }, [appendLog, settings.lowRamMode]);

  const toggleWakeLock = useCallback(
    async (desired?: boolean) => {
      const nextState = desired !== undefined ? desired : !wakeLockActive;
      const nav = navigator as unknown as {
        wakeLock?: { request: (type: 'screen') => Promise<{ release: () => Promise<void> }> };
      };
      if (!nextState) {
        await wakeLockRef.current?.release().catch(() => {});
        wakeLockRef.current = null;
        setWakeLockActive(false);
        appendLog('Wake Lock', 'Released screen wake lock.', 'info');
        return false;
      }
      if (!nav.wakeLock) {
        appendLog('Wake Lock', 'Screen Wake Lock API unavailable here.', 'warning');
        return false;
      }
      try {
        wakeLockRef.current = await nav.wakeLock.request('screen');
        setWakeLockActive(true);
        appendLog('Wake Lock', 'Screen Wake Lock active.', 'success');
        return true;
      } catch {
        appendLog('Wake Lock', 'Wake Lock request declined by browser.', 'warning');
        return false;
      }
    },
    [appendLog, wakeLockActive],
  );

  const writeClipboard = useCallback(
    async (text: string, label = 'Clipboard') => {
      try {
        await navigator.clipboard.writeText(text);
        setTelemetry((prev) => ({ ...prev, clipboardPreview: text.slice(0, 120) }));
        appendLog(label, `Copied ${text.length} chars to clipboard.`, 'success');
        return true;
      } catch {
        appendLog(label, 'Clipboard write blocked; select and copy manually.', 'warning');
        return false;
      }
    },
    [appendLog],
  );

  const readClipboard = useCallback(async () => {
    try {
      const text = await navigator.clipboard.readText();
      setTelemetry((prev) => ({ ...prev, clipboardPreview: text.slice(0, 120) }));
      appendLog('Clipboard', `Synced ${text.length} chars from phone clipboard.`, 'success');
      return text;
    } catch {
      appendLog('Clipboard', 'Clipboard read permission needed in browser prompt.', 'warning');
      return null;
    }
  }, [appendLog]);

  const sharePayload = useCallback(
    async (title: string, text: string, url?: string) => {
      if (navigator.share) {
        try {
          await navigator.share({ title, text, ...(url ? { url } : {}) });
          appendLog('Share Sheet', 'Shared payload via native mobile Share Sheet.', 'success');
          return true;
        } catch {
          appendLog('Share Sheet', 'Share cancelled.', 'info');
          return false;
        }
      }
      await writeClipboard([title, text, url].filter(Boolean).join('\n'), 'Share Fallback');
      return false;
    },
    [appendLog, writeClipboard],
  );

  const scanBluetooth = useCallback(async () => {
    const nav = navigator as unknown as {
      bluetooth?: {
        requestDevice: (opts: { acceptAllDevices: boolean }) => Promise<{ name?: string; id: string }>;
      };
    };
    if (!nav.bluetooth) {
      appendLog(
        'Bluetooth LE',
        'Web Bluetooth requires Chrome on Android or macOS/Windows over HTTPS.',
        'warning',
      );
      return null;
    }
    try {
      const device = await nav.bluetooth.requestDevice({ acceptAllDevices: true });
      const label = device.name || `BLE Device (${device.id.slice(0, 8)})`;
      setTelemetry((prev) => ({ ...prev, bleDeviceName: label }));
      appendLog('Bluetooth LE', `Paired device: ${label}`, 'success');
      return label;
    } catch (err) {
      appendLog(
        'Bluetooth LE',
        err instanceof Error ? err.message : 'Bluetooth scan cancelled.',
        'info',
      );
      return null;
    }
  }, [appendLog]);

  const pickContact = useCallback(async () => {
    const nav = navigator as unknown as {
      contacts?: {
        select: (
          props: string[],
          opts: { multiple: boolean },
        ) => Promise<Array<{ name?: string[]; tel?: string[]; email?: string[] }>>;
      };
    };
    if (!nav.contacts?.select) {
      appendLog(
        'Contacts',
        'Contact Picker API is supported in Chrome on Android and installed PWAs/APKs.',
        'warning',
      );
      return null;
    }
    try {
      const picked = await nav.contacts.select(['name', 'tel', 'email'], { multiple: false });
      const first = picked[0];
      if (!first) return null;
      const summary = `${first.name?.[0] ?? 'Contact'} (${first.tel?.[0] ?? first.email?.[0] ?? ''})`;
      appendLog('Contacts', `Picked contact: ${summary}`, 'success');
      return summary;
    } catch {
      appendLog('Contacts', 'Contact picker closed.', 'info');
      return null;
    }
  }, [appendLog]);

  const speakText = useCallback(
    (text: string, rate = 1) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
        appendLog('Speech', 'Speech Synthesis unavailable.', 'warning');
        return false;
      }
      window.speechSynthesis.cancel();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = rate;
      window.speechSynthesis.speak(utter);
      appendLog('Speech', `Speaking ${text.slice(0, 48)}...`, 'success');
      return true;
    },
    [appendLog],
  );

  const startVoiceDictation = useCallback(
    (onTranscript: (text: string) => void) => {
      const win = window as unknown as {
        SpeechRecognition?: new () => SpeechRecognitionLike;
        webkitSpeechRecognition?: new () => SpeechRecognitionLike;
      };
      const SpeechCtor = win.SpeechRecognition || win.webkitSpeechRecognition;
      if (!SpeechCtor) {
        appendLog(
          'Voice Input',
          'Speech Recognition requires Chrome, Edge, or Android WebView microphone access.',
          'warning',
        );
        return false;
      }
      if (isListeningVoice) {
        recognitionRef.current?.stop();
        setIsListeningVoice(false);
        return false;
      }
      const recognition = new SpeechCtor();
      recognition.lang = 'en-US';
      recognition.interimResults = false;
      recognition.maxAlternatives = 1;
      recognition.onresult = (ev) => {
        const transcript = ev.results?.[0]?.[0]?.transcript ?? '';
        if (transcript) {
          onTranscript(transcript);
          appendLog('Voice Input', `Captured dictation: "${transcript}"`, 'success');
        }
      };
      recognition.onerror = (ev) => {
        appendLog('Voice Input', `Microphone error: ${ev.error}`, 'warning');
        setIsListeningVoice(false);
      };
      recognition.onend = () => {
        setIsListeningVoice(false);
      };
      recognitionRef.current = recognition;
      recognition.start();
      setIsListeningVoice(true);
      return true;
    },
    [appendLog, isListeningVoice],
  );

  const launchIntent = useCallback(
    (kind: IntentKind, target: string, message = '') => {
      try {
        const uri = buildAndroidIntentUri(kind, target, message);
        const anchor = document.createElement('a');
        anchor.href = uri;
        if (kind === 'url' || kind === 'maps') {
          anchor.target = '_blank';
          anchor.rel = 'noopener noreferrer';
        }
        anchor.click();
        appendLog('Intent Bridge', `Launched ${kind} intent: ${uri}`, 'success');
        return uri;
      } catch (err) {
        appendLog(
          'Intent Bridge',
          err instanceof Error ? err.message : 'Invalid intent target.',
          'warning',
        );
        return null;
      }
    },
    [appendLog],
  );

  // Execute incoming MCP commands received over SSE
  const executeIncomingCommand = useCallback(
    (cmd: BridgeCommand) => {
      const args = cmd.args;
      switch (cmd.tool) {
        case 'phone_vibrate_pattern': {
          const p = String(args.pattern || 'confirm') as 'confirm' | 'pulse' | 'alert' | 'sos';
          triggerVibrate(p);
          break;
        }
        case 'phone_send_notification': {
          void sendNotification(String(args.title || 'MuseLink Alert'), String(args.body || ''));
          break;
        }
        case 'phone_clipboard_sync': {
          void writeClipboard(String(args.text || ''), 'Muse MCP Clipboard');
          break;
        }
        case 'phone_speak_tts': {
          speakText(String(args.text || ''), Number(args.rate) || 1);
          break;
        }
        case 'phone_wake_lock': {
          void toggleWakeLock(String(args.active) === 'true');
          break;
        }
        case 'phone_open_intent': {
          const kind = String(args.kind || 'url') as IntentKind;
          launchIntent(kind, String(args.target || ''), String(args.message || ''));
          break;
        }
        case 'phone_share_sheet': {
          void sharePayload(
            String(args.title || 'MuseLink Share'),
            String(args.text || ''),
            args.url ? String(args.url) : undefined,
          );
          break;
        }
        default:
          appendLog('MCP Bridge', `Executed tool ${cmd.tool}`, 'info');
      }
    },
    [
      appendLog,
      launchIntent,
      sendNotification,
      sharePayload,
      speakText,
      toggleWakeLock,
      triggerVibrate,
      writeClipboard,
    ],
  );

  // Subscribe to Server-Sent Events for live MCP -> Phone commands & Muse Web pairing
  useEffect(() => {
    const source = new EventSource(
      `/api/bridge/events?sessionId=${encodeURIComponent(settings.sessionId)}`,
    );
    source.addEventListener('connected', (ev) => {
      setSseConnected(true);
      try {
        const data = JSON.parse((ev as MessageEvent).data) as { pairing?: PairingState };
        if (data.pairing) {
          setPairing(data.pairing);
        }
      } catch {
        // Ignore
      }
    });
    source.addEventListener('mcp-paired', (ev) => {
      try {
        const nextPairing = JSON.parse((ev as MessageEvent).data) as PairingState;
        setPairing(nextPairing);
        appendLog('Muse Web', `Paired live with ${nextPairing.clientName || 'Muse Web'}`, 'success');
      } catch {
        // Ignore
      }
    });
    source.addEventListener('command', (ev) => {
      try {
        const cmd = JSON.parse((ev as MessageEvent).data) as BridgeCommand;
        appendLog('Muse MCP', `Executed: ${cmd.tool}`, 'info');
        executeIncomingCommand(cmd);
      } catch {
        // Ignore malformed event
      }
    });
    source.onerror = () => {
      setSseConnected(false);
    };
    return () => {
      source.close();
      setSseConnected(false);
    };
  }, [settings.sessionId, appendLog, executeIncomingCommand]);

  return {
    telemetry,
    sseConnected,
    pairing,
    wakeLockActive,
    isListeningVoice,
    logs,
    appendLog,
    collectAndSyncTelemetry,
    triggerVibrate,
    sendNotification,
    requestGeolocation,
    toggleWakeLock,
    writeClipboard,
    readClipboard,
    sharePayload,
    scanBluetooth,
    pickContact,
    speakText,
    startVoiceDictation,
    launchIntent,
  };
}
