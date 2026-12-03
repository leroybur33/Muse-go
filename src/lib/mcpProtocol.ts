export interface McpToolDefinition {
  name: string;
  description: string;
  inputSchema: {
    type: 'object';
    properties: Record<string, { type: string; description: string; enum?: string[] }>;
    required?: string[];
  };
}

export interface PhoneTelemetrySnapshot {
  sessionId: string;
  deviceName: string;
  updatedAt: string;
  platform: string;
  batteryLevel: number | null;
  batteryCharging: boolean | null;
  networkType: string | null;
  downlinkMbps: number | null;
  online: boolean;
  latitude: number | null;
  longitude: number | null;
  deviceMemoryGb: number | null;
  cpuCores: number | null;
  bleDeviceName: string | null;
  clipboardPreview: string | null;
  enabledConnectors: string[];
  lowRamMode: boolean;
}

export interface BridgeCommand {
  id: string;
  sessionId: string;
  tool: string;
  args: Record<string, unknown>;
  createdAt: string;
  source: 'mcp' | 'local-test' | 'api';
  status: 'queued' | 'dispatched';
}

export interface JsonRpcRequest {
  jsonrpc?: string;
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export interface JsonRpcResponse {
  jsonrpc: '2.0';
  id: string | number | null;
  result?: unknown;
  error?: {
    code: number;
    message: string;
  };
}

export const MUSE_MCP_TOOLS: McpToolDefinition[] = [
  {
    name: 'phone_get_device_telemetry',
    description:
      'Read live phone telemetry synced from MuseLink (battery percentage, charging state, network speed, GPS coordinates, memory, and active connectors).',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: {
          type: 'string',
          description: 'Optional phone bridge session identifier.',
        },
      },
    },
  },
  {
    name: 'phone_send_notification',
    description: 'Send a real push/OS notification directly to the paired smartphone.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Notification headline.' },
        body: { type: 'string', description: 'Notification message body.' },
        urgency: {
          type: 'string',
          description: 'Alert priority level.',
          enum: ['normal', 'high'],
        },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'phone_vibrate_pattern',
    description: 'Trigger a tactile haptic vibration pattern on the user phone.',
    inputSchema: {
      type: 'object',
      properties: {
        pattern: {
          type: 'string',
          description: 'Vibration cadence preset.',
          enum: ['confirm', 'pulse', 'alert', 'sos'],
        },
      },
      required: ['pattern'],
    },
  },
  {
    name: 'phone_open_intent',
    description:
      'Queue a phone deep-link or Android intent (dialer, SMS draft, email, maps navigation, or web URL).',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          description: 'Intent action category.',
          enum: ['dial', 'sms', 'email', 'maps', 'url'],
        },
        target: { type: 'string', description: 'Phone number, email, coordinates, or URL.' },
        message: { type: 'string', description: 'Optional SMS body or email subject/body.' },
      },
      required: ['kind', 'target'],
    },
  },
  {
    name: 'phone_clipboard_sync',
    description: 'Send text, commands, or snippets from Muse directly into the phone clipboard queue.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text content to sync to the phone clipboard.' },
        label: { type: 'string', description: 'Optional short label describing the snippet.' },
      },
      required: ['text'],
    },
  },
  {
    name: 'phone_share_sheet',
    description: 'Open the native mobile Share Sheet on the paired phone with title, text, or URL.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Share title.' },
        text: { type: 'string', description: 'Share text payload.' },
        url: { type: 'string', description: 'Optional URL to share.' },
      },
      required: ['text'],
    },
  },
  {
    name: 'phone_speak_tts',
    description: 'Speak a short message aloud using the phone speech synthesizer.',
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'Text to read aloud.' },
        rate: { type: 'string', description: 'Speech rate multiplier (e.g. 1.0).' },
      },
      required: ['text'],
    },
  },
  {
    name: 'phone_wake_lock',
    description: 'Toggle Screen Wake Lock on the phone so the display stays awake during long tasks.',
    inputSchema: {
      type: 'object',
      properties: {
        active: { type: 'string', description: 'true to keep screen awake, false to release.', enum: ['true', 'false'] },
      },
      required: ['active'],
    },
  },
];

export interface McpBridgeContext {
  getTelemetry: (sessionId: string) => PhoneTelemetrySnapshot | null;
  enqueueCommand: (sessionId: string, tool: string, args: Record<string, unknown>) => BridgeCommand;
}

export function createDefaultTelemetry(sessionId = 'default-phone'): PhoneTelemetrySnapshot {
  return {
    sessionId,
    deviceName: 'Unpaired Phone',
    updatedAt: new Date(0).toISOString(),
    platform: 'Web / Android PWA',
    batteryLevel: null,
    batteryCharging: null,
    networkType: null,
    downlinkMbps: null,
    online: true,
    latitude: null,
    longitude: null,
    deviceMemoryGb: null,
    cpuCores: null,
    bleDeviceName: null,
    clipboardPreview: null,
    enabledConnectors: [],
    lowRamMode: false,
  };
}

export function handleMcpJsonRpc(
  request: JsonRpcRequest,
  ctx: McpBridgeContext,
  defaultSessionId = 'default-phone',
): JsonRpcResponse {
  const id = request.id ?? null;

  if (!request || typeof request.method !== 'string') {
    return {
      jsonrpc: '2.0',
      id,
      error: { code: -32600, message: 'Invalid JSON-RPC request: missing method.' },
    };
  }

  switch (request.method) {
    case 'initialize':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          protocolVersion: '2024-11-05',
          capabilities: {
            tools: { listChanged: false },
          },
          serverInfo: {
            name: 'muselink-phone-bridge',
            version: '1.2.0',
          },
        },
      };

    case 'notifications/initialized':
    case 'ping':
      return {
        jsonrpc: '2.0',
        id,
        result: {},
      };

    case 'tools/list':
      return {
        jsonrpc: '2.0',
        id,
        result: {
          tools: MUSE_MCP_TOOLS,
        },
      };

    case 'tools/call': {
      const params = (request.params ?? {}) as {
        name?: unknown;
        arguments?: Record<string, unknown>;
      };
      const toolName = typeof params.name === 'string' ? params.name : '';
      const args =
        params.arguments && typeof params.arguments === 'object' ? params.arguments : {};

      const toolExists = MUSE_MCP_TOOLS.some((t) => t.name === toolName);
      if (!toolExists) {
        return {
          jsonrpc: '2.0',
          id,
          error: { code: -32601, message: `Unknown MCP tool: ${toolName}` },
        };
      }

      const sessionId =
        typeof args.sessionId === 'string' && args.sessionId.trim().length > 0
          ? args.sessionId.trim()
          : defaultSessionId;

      if (toolName === 'phone_get_device_telemetry') {
        const snapshot = ctx.getTelemetry(sessionId) ?? createDefaultTelemetry(sessionId);
        return {
          jsonrpc: '2.0',
          id,
          result: {
            content: [
              {
                type: 'text',
                text: JSON.stringify(snapshot, null, 2),
              },
            ],
            isError: false,
          },
        };
      }

      const requiredFields =
        MUSE_MCP_TOOLS.find((t) => t.name === toolName)?.inputSchema.required ?? [];
      for (const field of requiredFields) {
        const value = args[field];
        if (value === undefined || value === null || String(value).trim() === '') {
          return {
            jsonrpc: '2.0',
            id,
            error: {
              code: -32602,
              message: `Missing required argument "${field}" for tool "${toolName}".`,
            },
          };
        }
      }

      const command = ctx.enqueueCommand(sessionId, toolName, args);
      return {
        jsonrpc: '2.0',
        id,
        result: {
          content: [
            {
              type: 'text',
              text: JSON.stringify(
                {
                  accepted: true,
                  commandId: command.id,
                  tool: command.tool,
                  sessionId: command.sessionId,
                  dispatchedAt: command.createdAt,
                },
                null,
                2,
              ),
            },
          ],
          isError: false,
        },
      };
    }

    default:
      return {
        jsonrpc: '2.0',
        id,
        error: { code: -32601, message: `Method not found: ${request.method}` },
      };
  }
}
