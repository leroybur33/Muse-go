import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildAndroidIntentUri,
  composeMusePromptWithContext,
  DEFAULT_CONNECTORS,
  filterConnectors,
  validateCustomPluginInput,
} from './connectors.ts';
import {
  createDefaultTelemetry,
  handleMcpJsonRpc,
  MUSE_MCP_TOOLS,
} from './mcpProtocol.ts';
import {
  compareSemver,
  createDefaultSettings,
  evaluateLowRamDefaults,
  sanitizeMuseUrl,
} from './settingsStore.ts';

test('composeMusePromptWithContext attaches selected phone telemetry cleanly', () => {
  const telemetry = {
    ...createDefaultTelemetry('phone-1'),
    deviceName: 'Pixel 9',
    batteryLevel: 0.74,
    batteryCharging: true,
    networkType: '4g',
    downlinkMbps: 24,
    latitude: 37.7749,
    longitude: -122.4194,
    bleDeviceName: 'Pixel Buds',
  };

  const composed = composeMusePromptWithContext('Summarize my surroundings', telemetry, {
    includeBattery: true,
    includeLocation: true,
    includeNetwork: true,
    includeClipboard: false,
    includeBluetooth: true,
  });

  assert.match(composed, /Summarize my surroundings/);
  assert.match(composed, /74% \(charging\)/);
  assert.match(composed, /37\.77490, -122\.41940/);
  assert.match(composed, /Pixel Buds/);
});

test('buildAndroidIntentUri formats safe dial, sms, maps, and rejects unsafe schemes', () => {
  assert.equal(buildAndroidIntentUri('dial', '+1 (555) 010-9988'), 'tel:+15550109988');
  assert.equal(
    buildAndroidIntentUri('sms', '+15550109988', 'Running 5m late'),
    'sms:+15550109988?body=Running%205m%20late',
  );
  assert.equal(
    buildAndroidIntentUri('maps', 'Golden Gate'),
    'https://maps.google.com/?q=Golden%20Gate',
  );
  assert.throws(() => buildAndroidIntentUri('url', 'javascript:alert(1)'));
});

test('filterConnectors and validateCustomPluginInput enforce filter and URL rules', () => {
  const hardware = filterConnectors(DEFAULT_CONNECTORS, 'hardware', 'ble');
  assert.equal(hardware.length, 1);
  assert.equal(hardware[0].id, 'web-bluetooth');

  assert.equal(
    validateCustomPluginInput({
      name: 'Tasker Webhook',
      summary: 'Triggers local Tasker profile',
      endpointUrl: 'https://home.example.com/hook',
    }).valid,
    true,
  );

  const bad = validateCustomPluginInput({
    name: 'A',
    summary: 'Bad',
    endpointUrl: 'ftp://invalid',
  });
  assert.equal(bad.valid, false);
});

test('handleMcpJsonRpc lists phone tools and dispatches tool calls', () => {
  const queued: Array<{ sessionId: string; tool: string; args: Record<string, unknown> }> = [];
  const ctx = {
    getTelemetry: (sid: string) => ({ ...createDefaultTelemetry(sid), batteryLevel: 0.9 }),
    enqueueCommand: (sessionId: string, tool: string, args: Record<string, unknown>) => {
      queued.push({ sessionId, tool, args });
      return {
        id: 'cmd_1',
        sessionId,
        tool,
        args,
        createdAt: '2026-12-02T00:00:00.000Z',
        source: 'mcp' as const,
        status: 'dispatched' as const,
      };
    },
  };

  const listRes = handleMcpJsonRpc({ jsonrpc: '2.0', id: 1, method: 'tools/list' }, ctx);
  assert.equal((listRes.result as { tools: unknown[] }).tools.length, MUSE_MCP_TOOLS.length);

  const telRes = handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 2,
      method: 'tools/call',
      params: { name: 'phone_get_device_telemetry', arguments: { sessionId: 'my-phone' } },
    },
    ctx,
  );
  const telText = ((telRes.result as { content: Array<{ text: string }> }).content[0]).text;
  assert.match(telText, /"batteryLevel": 0.9/);

  const vibRes = handleMcpJsonRpc(
    {
      jsonrpc: '2.0',
      id: 3,
      method: 'tools/call',
      params: { name: 'phone_vibrate_pattern', arguments: { pattern: 'pulse' } },
    },
    ctx,
    'my-phone',
  );
  assert.equal(queued.length, 1);
  assert.equal(queued[0].tool, 'phone_vibrate_pattern');
  assert.equal(queued[0].sessionId, 'my-phone');
  assert.equal(vibRes.error, undefined);
});

test('Low-RAM defaults, URL sanitizer, and semver comparison behave accurately', () => {
  assert.equal(evaluateLowRamDefaults(2, 8).recommended, true);
  assert.equal(evaluateLowRamDefaults(null, 4).recommended, true);
  assert.equal(evaluateLowRamDefaults(8, 4).recommended, false);
  assert.equal(evaluateLowRamDefaults(8, 8).recommended, false);

  const lowRamSettings = createDefaultSettings(2, 4);
  assert.equal(lowRamSettings.lowRamMode, true);
  assert.equal(lowRamSettings.lowRamMaxLogEntries, 20);

  assert.equal(compareSemver('1.2.0', '1.3.0'), -1);
  assert.equal(compareSemver('v1.2.0', '1.2.0'), 0);
  assert.equal(compareSemver('2.0.0', '1.9.9'), 1);

  assert.equal(sanitizeMuseUrl('javascript:alert(1)'), 'https://muse.ai');
  assert.equal(sanitizeMuseUrl('https://muse.ai/'), 'https://muse.ai');
});
