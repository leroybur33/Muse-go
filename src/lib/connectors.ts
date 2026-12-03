import type { PhoneTelemetrySnapshot } from './mcpProtocol.ts';

export type ConnectorCategory = 'all' | 'hardware' | 'os-intent' | 'media' | 'custom';

export interface ConnectorPlugin {
  id: string;
  name: string;
  category: Exclude<ConnectorCategory, 'all'>;
  summary: string;
  capabilityHint: string;
  mcpTool: string;
  enabled: boolean;
  isCustom?: boolean;
  endpointUrl?: string;
  intentTemplate?: string;
}

export const DEFAULT_CONNECTORS: ConnectorPlugin[] = [
  {
    id: 'battery-network',
    name: 'Battery & Network Telemetry',
    category: 'hardware',
    summary: 'Streams live battery percentage, charging status, and network bandwidth to Muse.',
    capabilityHint: 'Battery Status & Network Information APIs',
    mcpTool: 'phone_get_device_telemetry',
    enabled: true,
  },
  {
    id: 'geolocation-maps',
    name: 'GPS Location & Maps Intent',
    category: 'hardware',
    summary: 'Attaches coordinates to Muse prompts and launches turn-by-turn navigation intents.',
    capabilityHint: 'Geolocation API & geo: deep link',
    mcpTool: 'phone_open_intent',
    enabled: true,
  },
  {
    id: 'haptics-engine',
    name: 'Haptic & Vibration Engine',
    category: 'hardware',
    summary: 'Lets Muse trigger distinct physical vibration patterns when tasks finish.',
    capabilityHint: 'Vibration API (Android & APK)',
    mcpTool: 'phone_vibrate_pattern',
    enabled: true,
  },
  {
    id: 'web-share-target',
    name: 'Android Share Sheet & Target',
    category: 'os-intent',
    summary: 'Share links, images, or text from any phone app directly into MuseLink.',
    capabilityHint: 'Web Share API & Manifest share_target',
    mcpTool: 'phone_share_sheet',
    enabled: true,
  },
  {
    id: 'clipboard-bridge',
    name: 'Two-Way Clipboard Sync',
    category: 'os-intent',
    summary: 'Copies phone context for Muse Web and writes Muse MCP outputs to your clipboard.',
    capabilityHint: 'Async Clipboard API',
    mcpTool: 'phone_clipboard_sync',
    enabled: true,
  },
  {
    id: 'contacts-telephony',
    name: 'Contacts, Dialer & SMS Bridge',
    category: 'os-intent',
    summary: 'Picks phone contacts and prepares tap-to-call or pre-filled SMS drafts for Muse.',
    capabilityHint: 'Contact Picker API & tel:/sms: intents',
    mcpTool: 'phone_open_intent',
    enabled: true,
  },
  {
    id: 'notifications-wakelock',
    name: 'Push Alerts & Screen Wake Lock',
    category: 'os-intent',
    summary: 'Delivers background Muse alerts and keeps the display awake during active runs.',
    capabilityHint: 'Notifications & Screen Wake Lock APIs',
    mcpTool: 'phone_send_notification',
    enabled: true,
  },
  {
    id: 'web-bluetooth',
    name: 'Bluetooth LE Device Scanner',
    category: 'hardware',
    summary: 'Pairs nearby BLE wearables, sensors, or audio hardware to expose name & status.',
    capabilityHint: 'Web Bluetooth API (Chrome / Android)',
    mcpTool: 'phone_get_device_telemetry',
    enabled: false,
  },
  {
    id: 'voice-camera',
    name: 'Voice Dictation & Speech Output',
    category: 'media',
    summary: 'Dictates hands-free prompts into Muse and reads MCP voice replies aloud.',
    capabilityHint: 'Web Speech Recognition & Synthesis',
    mcpTool: 'phone_speak_tts',
    enabled: true,
  },
];

export type IntentKind = 'dial' | 'sms' | 'email' | 'maps' | 'url';

export function buildAndroidIntentUri(kind: IntentKind, target: string, message = ''): string {
  const trimmedTarget = target.trim();
  if (!trimmedTarget) {
    throw new Error('Target is required to build a phone intent URI.');
  }

  switch (kind) {
    case 'dial': {
      const cleaned = trimmedTarget.replace(/[^\d+*#]/g, '');
      if (!cleaned) throw new Error('Enter a valid phone number.');
      return `tel:${cleaned}`;
    }
    case 'sms': {
      const cleaned = trimmedTarget.replace(/[^\d+*#]/g, '');
      if (!cleaned) throw new Error('Enter a valid phone number for SMS.');
      return message.trim()
        ? `sms:${cleaned}?body=${encodeURIComponent(message.trim())}`
        : `sms:${cleaned}`;
    }
    case 'email': {
      const params = new URLSearchParams();
      if (message.trim()) params.set('body', message.trim());
      const query = params.toString();
      return query ? `mailto:${trimmedTarget}?${query}` : `mailto:${trimmedTarget}`;
    }
    case 'maps': {
      return `https://maps.google.com/?q=${encodeURIComponent(trimmedTarget)}`;
    }
    case 'url': {
      let parsed: URL;
      try {
        parsed = new URL(trimmedTarget);
      } catch {
        throw new Error('URL must include https:// or http://.');
      }
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
        throw new Error('Only http and https URLs are permitted.');
      }
      return parsed.toString();
    }
  }
}

export interface ContextAttachOptions {
  includeBattery: boolean;
  includeLocation: boolean;
  includeNetwork: boolean;
  includeClipboard: boolean;
  includeBluetooth: boolean;
}

export function composeMusePromptWithContext(
  userPrompt: string,
  telemetry: PhoneTelemetrySnapshot,
  options: ContextAttachOptions,
): string {
  const contextLines: string[] = [];

  if (options.includeBattery && telemetry.batteryLevel !== null) {
    const pct = Math.round(telemetry.batteryLevel * 100);
    const chargingText = telemetry.batteryCharging ? 'charging' : 'on battery';
    contextLines.push(`- Phone Battery: ${pct}% (${chargingText})`);
  }

  if (options.includeNetwork) {
    const netParts = [telemetry.online ? 'online' : 'offline'];
    if (telemetry.networkType) netParts.push(telemetry.networkType);
    if (telemetry.downlinkMbps !== null) netParts.push(`${telemetry.downlinkMbps} Mbps`);
    contextLines.push(`- Network: ${netParts.join(', ')}`);
  }

  if (
    options.includeLocation &&
    telemetry.latitude !== null &&
    telemetry.longitude !== null
  ) {
    contextLines.push(
      `- GPS Coordinates: ${telemetry.latitude.toFixed(5)}, ${telemetry.longitude.toFixed(5)}`,
    );
  }

  if (options.includeBluetooth && telemetry.bleDeviceName) {
    contextLines.push(`- Paired BLE Device: ${telemetry.bleDeviceName}`);
  }

  if (options.includeClipboard && telemetry.clipboardPreview) {
    contextLines.push(`- Phone Clipboard: ${telemetry.clipboardPreview}`);
  }

  const trimmedPrompt = userPrompt.trim();
  if (contextLines.length === 0) {
    return trimmedPrompt;
  }

  const header = `[Phone Context via MuseLink · ${telemetry.deviceName}]`;
  return trimmedPrompt
    ? `${trimmedPrompt}\n\n${header}\n${contextLines.join('\n')}`
    : `${header}\n${contextLines.join('\n')}`;
}

export function filterConnectors(
  plugins: ConnectorPlugin[],
  category: ConnectorCategory,
  query: string,
): ConnectorPlugin[] {
  const normalizedQuery = query.trim().toLowerCase();
  return plugins.filter((plugin) => {
    const matchesCategory = category === 'all' || plugin.category === category;
    if (!matchesCategory) return false;
    if (!normalizedQuery) return true;
    return (
      plugin.name.toLowerCase().includes(normalizedQuery) ||
      plugin.summary.toLowerCase().includes(normalizedQuery) ||
      plugin.mcpTool.toLowerCase().includes(normalizedQuery)
    );
  });
}

export function validateCustomPluginInput(input: {
  name: string;
  summary: string;
  endpointUrl: string;
}): { valid: true } | { valid: false; error: string } {
  if (input.name.trim().length < 2) {
    return { valid: false, error: 'Plugin name must be at least 2 characters.' };
  }
  if (input.summary.trim().length < 5) {
    return { valid: false, error: 'Add a short description of what this connector does.' };
  }
  const urlStr = input.endpointUrl.trim();
  try {
    const parsed = new URL(urlStr);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      return { valid: false, error: 'Endpoint URL must start with https:// or http://.' };
    }
  } catch {
    return { valid: false, error: 'Enter a valid http:// or https:// webhook or intent URL.' };
  }
  return { valid: true };
}
