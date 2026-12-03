import 'dotenv/config';
import express from 'express';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { GoogleGenAI, Type } from '@google/genai';
import type { FunctionDeclaration } from '@google/genai';
import {
  createDefaultTelemetry,
  handleMcpJsonRpc,
  MUSE_MCP_TOOLS,
} from './src/lib/mcpProtocol.ts';
import type {
  BridgeCommand,
  JsonRpcRequest,
  PhoneTelemetrySnapshot,
} from './src/lib/mcpProtocol.ts';
import { compareSemver, CURRENT_APP_VERSION } from './src/lib/settingsStore.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT || 3000);
const isProduction = process.env.NODE_ENV === 'production';

interface PairingState {
  paired: boolean;
  pairedAt: string | null;
  clientName: string | null;
}

// In-memory phone bridge state (live per running server instance)
const telemetryBySession = new Map<string, PhoneTelemetrySnapshot>();
const commandHistoryBySession = new Map<string, BridgeCommand[]>();
const sseClientsBySession = new Map<string, Set<express.Response>>();
const pairingBySession = new Map<string, PairingState>();

function getSessionTelemetry(sessionId: string): PhoneTelemetrySnapshot | null {
  return telemetryBySession.get(sessionId) ?? null;
}

function markSessionPaired(sessionId: string, clientName: string) {
  const next: PairingState = {
    paired: true,
    pairedAt: new Date().toISOString(),
    clientName,
  };
  pairingBySession.set(sessionId, next);

  const clients = sseClientsBySession.get(sessionId);
  if (clients) {
    const payload = `event: mcp-paired\ndata: ${JSON.stringify(next)}\n\n`;
    for (const res of clients) {
      res.write(payload);
    }
  }
}

function enqueueBridgeCommand(
  sessionId: string,
  tool: string,
  args: Record<string, unknown>,
  source: BridgeCommand['source'] = 'mcp',
): BridgeCommand {
  const command: BridgeCommand = {
    id: `cmd_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
    sessionId,
    tool,
    args,
    createdAt: new Date().toISOString(),
    source,
    status: 'dispatched',
  };

  const existing = commandHistoryBySession.get(sessionId) ?? [];
  const next = [command, ...existing].slice(0, 100);
  commandHistoryBySession.set(sessionId, next);

  const clients = sseClientsBySession.get(sessionId);
  if (clients) {
    const payload = `event: command\ndata: ${JSON.stringify(command)}\n\n`;
    for (const res of clients) {
      res.write(payload);
    }
  }
  return command;
}

function getLocalApkInfo(): { exists: boolean; url: string | null; sizeBytes: number | null } {
  const localApkPath = path.join(__dirname, 'public', 'downloads', 'muselink-latest.apk');
  if (fs.existsSync(localApkPath)) {
    const stat = fs.statSync(localApkPath);
    return {
      exists: true,
      url: '/downloads/muselink-latest.apk',
      sizeBytes: stat.size,
    };
  }
  return { exists: false, url: null, sizeBytes: null };
}

const GEMINI_PHONE_TOOLS: FunctionDeclaration[] = [
  {
    name: 'phone_send_notification',
    description: 'Send a native push notification to the user phone.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        title: { type: Type.STRING, description: 'Short notification title.' },
        body: { type: Type.STRING, description: 'Notification message text.' },
      },
      required: ['title', 'body'],
    },
  },
  {
    name: 'phone_vibrate_pattern',
    description: 'Trigger haptic vibration on the user phone.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        pattern: {
          type: Type.STRING,
          description: 'Preset: confirm, pulse, alert, or sos.',
        },
      },
      required: ['pattern'],
    },
  },
  {
    name: 'phone_open_intent',
    description:
      'Open a native phone action such as dialing a number, drafting an SMS text message, opening Maps navigation, drafting an email, or opening a URL.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        kind: {
          type: Type.STRING,
          description: 'Action type: dial, sms, maps, email, or url.',
        },
        target: {
          type: Type.STRING,
          description: 'Phone number, address/place name, email, or https URL.',
        },
        message: {
          type: Type.STRING,
          description: 'Optional SMS or email body text.',
        },
      },
      required: ['kind', 'target'],
    },
  },
  {
    name: 'phone_clipboard_sync',
    description: 'Copy useful text, code, or a summary directly onto the user phone clipboard.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING, description: 'Text to place on the phone clipboard.' },
      },
      required: ['text'],
    },
  },
  {
    name: 'phone_speak_tts',
    description: 'Read a message aloud through the phone speaker.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        text: { type: Type.STRING, description: 'Spoken text.' },
      },
      required: ['text'],
    },
  },
  {
    name: 'phone_wake_lock',
    description: 'Keep the phone screen awake or release screen wake lock.',
    parameters: {
      type: Type.OBJECT,
      properties: {
        active: { type: Type.STRING, description: 'true or false' },
      },
      required: ['active'],
    },
  },
];

async function createAppServer() {
  const app = express();
  app.use(express.json({ limit: '2mb' }));

  app.use((req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization, Mcp-Session-Id');
    if (req.method === 'OPTIONS') {
      res.status(204).end();
      return;
    }
    next();
  });

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      version: CURRENT_APP_VERSION,
      museApiConfigured: Boolean(process.env.MUSE_API_KEY),
      geminiFallbackConfigured: Boolean(
        process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY !== 'MY_GEMINI_API_KEY',
      ),
      activeSessions: telemetryBySession.size,
    });
  });

  app.get('/api/app/version', async (req, res) => {
    const queryRepo = typeof req.query.repo === 'string' ? req.query.repo.trim() : '';
    const repo = queryRepo || (process.env.GITHUB_REPO || '').trim();
    const localApk = getLocalApkInfo();

    let latestVersion = CURRENT_APP_VERSION;
    let releaseNotes = 'Play-unlocked universal Android APK build with full hardware connector permissions.';
    let apkDownloadUrl: string | null = localApk.url;
    let apkSizeBytes: number | null = localApk.sizeBytes;
    let releasePageUrl: string | null = repo ? `https://github.com/${repo}/releases/latest` : null;
    let source: 'github-release' | 'local-apk' | 'ci-ready' = localApk.exists
      ? 'local-apk'
      : 'ci-ready';
    let checkError: string | null = null;

    if (repo && /^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(repo)) {
      try {
        const ghRes = await fetch(`https://api.github.com/repos/${repo}/releases/latest`, {
          headers: {
            Accept: 'application/vnd.github+json',
            'User-Agent': 'MuseLink-Updater',
          },
        });
        if (ghRes.ok) {
          const data = (await ghRes.json()) as {
            tag_name?: string;
            html_url?: string;
            body?: string;
            assets?: Array<{ name: string; browser_download_url: string; size: number }>;
          };
          if (data.tag_name) {
            latestVersion = data.tag_name.replace(/^v/i, '');
          }
          if (data.body) {
            releaseNotes = data.body.slice(0, 400);
          }
          if (data.html_url) {
            releasePageUrl = data.html_url;
          }
          const apkAsset = data.assets?.find((a) => a.name.toLowerCase().endsWith('.apk'));
          if (apkAsset) {
            apkDownloadUrl = apkAsset.browser_download_url;
            apkSizeBytes = apkAsset.size;
            source = 'github-release';
          }
        } else if (ghRes.status === 404) {
          checkError = 'Repository found no published GitHub releases yet.';
        } else {
          checkError = `GitHub Releases returned status ${ghRes.status}.`;
        }
      } catch (err) {
        checkError = err instanceof Error ? err.message : 'Unable to reach GitHub Releases.';
      }
    }

    const updateAvailable = compareSemver(CURRENT_APP_VERSION, latestVersion) < 0;

    res.json({
      currentVersion: CURRENT_APP_VERSION,
      latestVersion,
      updateAvailable,
      apkDownloadUrl,
      apkSizeBytes,
      releasePageUrl,
      releaseNotes,
      source,
      checkError,
      androidCompat: {
        minSdk: 24,
        targetSdk: 35,
        playUnlocked: true,
        universalAbi: true,
        selfUpdaterEnabled: true,
      },
      checkedAt: new Date().toISOString(),
    });
  });

  app.post('/api/phone/telemetry', (req, res) => {
    const body = req.body as Partial<PhoneTelemetrySnapshot>;
    const sessionId =
      typeof body.sessionId === 'string' && body.sessionId.trim()
        ? body.sessionId.trim()
        : 'default-phone';

    const base = telemetryBySession.get(sessionId) ?? createDefaultTelemetry(sessionId);
    const updated: PhoneTelemetrySnapshot = {
      ...base,
      ...body,
      sessionId,
      updatedAt: new Date().toISOString(),
    };
    telemetryBySession.set(sessionId, updated);
    res.json({ ok: true, telemetry: updated });
  });

  app.get('/api/phone/telemetry', (req, res) => {
    const sessionId =
      typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
        ? req.query.sessionId.trim()
        : 'default-phone';
    const telemetry = telemetryBySession.get(sessionId) ?? createDefaultTelemetry(sessionId);
    const commands = commandHistoryBySession.get(sessionId) ?? [];
    const pairing = pairingBySession.get(sessionId) ?? {
      paired: false,
      pairedAt: null,
      clientName: null,
    };
    res.json({ telemetry, commands, pairing });
  });

  app.get('/api/bridge/events', (req, res) => {
    const sessionId =
      typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
        ? req.query.sessionId.trim()
        : 'default-phone';

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    let set = sseClientsBySession.get(sessionId);
    if (!set) {
      set = new Set();
      sseClientsBySession.set(sessionId, set);
    }
    set.add(res);

    const pairing = pairingBySession.get(sessionId) ?? {
      paired: false,
      pairedAt: null,
      clientName: null,
    };
    res.write(
      `event: connected\ndata: ${JSON.stringify({ sessionId, pairing, connectedAt: new Date().toISOString() })}\n\n`,
    );

    const keepAlive = setInterval(() => {
      res.write(': ping\n\n');
    }, 25000);

    req.on('close', () => {
      clearInterval(keepAlive);
      set?.delete(res);
    });
  });

  const handleMcpPost = (req: express.Request, res: express.Response) => {
    const querySession =
      typeof req.query.sessionId === 'string' && req.query.sessionId.trim()
        ? req.query.sessionId.trim()
        : 'default-phone';
    const rpcReq = req.body as JsonRpcRequest;

    if (
      rpcReq &&
      (rpcReq.method === 'initialize' ||
        rpcReq.method === 'tools/list' ||
        rpcReq.method === 'tools/call')
    ) {
      const clientInfo = (rpcReq.params?.clientInfo as { name?: string } | undefined)?.name;
      markSessionPaired(querySession, clientInfo || 'Muse Web Connector');
    }

    const response = handleMcpJsonRpc(
      rpcReq,
      {
        getTelemetry: getSessionTelemetry,
        enqueueCommand: (sid, tool, args) => enqueueBridgeCommand(sid, tool, args, 'mcp'),
      },
      querySession,
    );
    res.json(response);
  };

  app.post('/mcp', handleMcpPost);
  app.post('/api/mcp', handleMcpPost);

  app.get('/mcp', (_req, res) => {
    res.json({
      name: 'muselink-phone-bridge',
      protocol: 'MCP Streamable HTTP (JSON-RPC 2.0)',
      version: CURRENT_APP_VERSION,
      tools: MUSE_MCP_TOOLS.map((t) => ({ name: t.name, description: t.description })),
      usage: 'Paste this URL into Muse Settings -> Connectors -> Add Custom Connector.',
    });
  });

  // Direct Muse API / Server Bridge with Automatic Phone Tool Execution
  app.post('/api/muse/chat', async (req, res) => {
    const { prompt, sessionId = 'default-phone', history = [] } = req.body as {
      prompt?: string;
      sessionId?: string;
      history?: Array<{ role: 'user' | 'assistant'; content: string }>;
    };

    if (!prompt || !prompt.trim()) {
      res.status(400).json({ error: 'Prompt text is required.' });
      return;
    }

    const telemetry = telemetryBySession.get(sessionId) ?? createDefaultTelemetry(sessionId);
    const systemPrompt = [
      'You are MuseLink, acting as a native mobile Muse companion connected directly to the user phone.',
      `Current paired phone telemetry: ${JSON.stringify(telemetry)}`,
      'When the user asks you to perform a phone action (buzz/vibrate, send a notification, text/call someone, open maps directions, copy to clipboard, read aloud, or keep screen awake), call the matching phone tool immediately and confirm cleanly in 1-2 short sentences.',
    ].join('\n');

    const museApiKey = (process.env.MUSE_API_KEY || '').trim();
    const museApiUrl = (
      process.env.MUSE_API_URL || 'https://api.meta.ai/v1/chat/completions'
    ).trim();
    const museModel = (process.env.MUSE_MODEL || 'Muse-Spark').trim();

    if (museApiKey) {
      try {
        const messages = [
          { role: 'system', content: systemPrompt },
          ...history.slice(-8),
          { role: 'user', content: prompt.trim() },
        ];
        const apiRes = await fetch(museApiUrl, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${museApiKey}`,
          },
          body: JSON.stringify({
            model: museModel,
            messages,
          }),
        });

        if (!apiRes.ok) {
          const text = await apiRes.text();
          res.status(502).json({
            error: `Muse API returned ${apiRes.status}: ${text.slice(0, 200)}`,
          });
          return;
        }

        const data = (await apiRes.json()) as {
          choices?: Array<{ message?: { content?: string } }>;
        };
        const reply = data.choices?.[0]?.message?.content;
        res.json({
          mode: 'muse-api',
          model: museModel,
          reply: reply || 'No text returned from Muse API.',
          executedTools: [],
        });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Failed reaching Muse API endpoint.',
        });
        return;
      }
    }

    const geminiKey = (process.env.GEMINI_API_KEY || '').trim();
    if (geminiKey && geminiKey !== 'MY_GEMINI_API_KEY') {
      try {
        const ai = new GoogleGenAI({ apiKey: geminiKey });
        const contents = [
          ...history
            .slice(-6)
            .map((item) => `${item.role === 'user' ? 'User' : 'Assistant'}: ${item.content}`),
          `User: ${prompt.trim()}`,
        ].join('\n');

        const response = await ai.models.generateContent({
          model: 'gemini-4-hydrogen',
          contents,
          config: {
            systemInstruction: systemPrompt,
            tools: [{ functionDeclarations: GEMINI_PHONE_TOOLS }],
          },
        });

        const executedTools: BridgeCommand[] = [];
        const calls = response.functionCalls ?? [];
        for (const call of calls) {
          if (call.name) {
            const cmd = enqueueBridgeCommand(
              sessionId,
              call.name,
              (call.args ?? {}) as Record<string, unknown>,
              'api',
            );
            executedTools.push(cmd);
          }
        }

        let finalReply = response.text || '';
        if (!finalReply && executedTools.length > 0) {
          const summary = executedTools.map((c) => c.tool.replace('phone_', '')).join(', ');
          finalReply = `Done — triggered on your phone (${summary}).`;
        }

        res.json({
          mode: 'gemini-bridge',
          model: 'gemini-4-hydrogen',
          reply: finalReply || 'Completed.',
          executedTools,
        });
        return;
      } catch (err) {
        res.status(502).json({
          error: err instanceof Error ? err.message : 'Fallback model request failed.',
        });
        return;
      }
    }

    res.json({
      mode: 'web-relay',
      model: 'muse.ai',
      reply:
        'Prompt and live phone context are ready for Muse Web (muse.ai). Tap "Launch Muse Web" to continue in the web app.',
      executedTools: [],
    });
  });

  if (isProduction) {
    const distDir = path.join(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('/{*path}', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`MuseLink server listening on http://0.0.0.0:${PORT}`);
  });
}

createAppServer().catch((err) => {
  console.error('Failed to start MuseLink server:', err);
  process.exit(1);
});
