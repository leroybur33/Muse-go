import React, { useState } from 'react';
import { Check, CheckCircle2, Copy, ExternalLink, Play } from 'lucide-react';
import { MUSE_MCP_TOOLS } from '../lib/mcpProtocol';
import type { BridgeLogEntry, PairingState } from '../hooks/usePhoneBridge';
import type { AppSettings } from '../lib/settingsStore';

interface McpBridgeViewProps {
  settings: AppSettings;
  sseConnected: boolean;
  pairing: PairingState;
  logs: BridgeLogEntry[];
  onCopyText: (text: string, label?: string) => Promise<boolean>;
}

export const McpBridgeView: React.FC<McpBridgeViewProps> = ({
  settings,
  sseConnected,
  pairing,
  logs,
  onCopyText,
}) => {
  const [selectedTool, setSelectedTool] = useState(MUSE_MCP_TOOLS[0].name);
  const [argJson, setArgJson] = useState('{}');
  const [rpcOutput, setRpcOutput] = useState<string | null>(null);
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [isTesting, setIsTesting] = useState(false);
  const [showInspector, setShowInspector] = useState(false);

  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  const mcpUrl = `${origin}/mcp?sessionId=${encodeURIComponent(settings.sessionId)}`;

  const handleSelectTool = (toolName: string) => {
    setSelectedTool(toolName);
    switch (toolName) {
      case 'phone_vibrate_pattern':
        setArgJson(JSON.stringify({ pattern: 'pulse' }, null, 2));
        break;
      case 'phone_send_notification':
        setArgJson(
          JSON.stringify(
            { title: 'Muse Alert', body: 'Your Muse workflow finished.', urgency: 'high' },
            null,
            2,
          ),
        );
        break;
      case 'phone_clipboard_sync':
        setArgJson(JSON.stringify({ text: 'Synced from MuseLink', label: 'Muse' }, null, 2));
        break;
      case 'phone_open_intent':
        setArgJson(
          JSON.stringify(
            { kind: 'maps', target: 'Ferry Building San Francisco' },
            null,
            2,
          ),
        );
        break;
      case 'phone_speak_tts':
        setArgJson(JSON.stringify({ text: 'Hello from Meta Muse phone bridge.', rate: '1.0' }, null, 2));
        break;
      case 'phone_wake_lock':
        setArgJson(JSON.stringify({ active: 'true' }, null, 2));
        break;
      case 'phone_share_sheet':
        setArgJson(JSON.stringify({ title: 'MuseLink', text: 'Shared from Muse' }, null, 2));
        break;
      default:
        setArgJson(JSON.stringify({ sessionId: settings.sessionId }, null, 2));
    }
  };

  const handleRunMcpTool = async () => {
    setIsTesting(true);
    try {
      const parsedArgs = JSON.parse(argJson || '{}') as Record<string, unknown>;
      const res = await fetch(mcpUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          jsonrpc: '2.0',
          id: Date.now(),
          method: 'tools/call',
          params: {
            name: selectedTool,
            arguments: { ...parsedArgs, sessionId: settings.sessionId },
          },
        }),
      });
      const data = await res.json();
      setRpcOutput(JSON.stringify(data, null, 2));
    } catch (err) {
      setRpcOutput(
        JSON.stringify(
          { error: err instanceof Error ? err.message : 'Invalid JSON arguments' },
          null,
          2,
        ),
      );
    } finally {
      setIsTesting(false);
    }
  };

  const handleCopyMcpUrl = async () => {
    await onCopyText(mcpUrl, 'Muse Connector Link');
    setCopiedUrl(true);
    window.setTimeout(() => setCopiedUrl(false), 2000);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900 dark:text-white">
            Muse Web Sync
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            Pair muse.ai with your phone once so Muse Web can control your sensors and alerts automatically.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setShowInspector((prev) => !prev)}
          className="rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2 text-xs font-medium text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[40px] whitespace-nowrap shrink-0"
        >
          {showInspector ? 'Hide Developer Tester' : 'Show Developer Tester'}
        </button>
      </div>

      {/* Friendly Pairing Card */}
      <section className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>{sseConnected ? 'Phone Online' : 'Connecting'}</span>
              <span aria-hidden="true">·</span>
              {pairing.paired ? (
                <span className="inline-flex items-center gap-1 text-emerald-700 dark:text-emerald-300 font-medium">
                  <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Paired with {pairing.clientName || 'Muse Web'}</span>
                </span>
              ) : (
                <span>Waiting for Muse Web connection</span>
              )}
            </div>
            <p className="mt-1.5 font-mono text-sm text-slate-900 dark:text-slate-100 break-all">
              {mcpUrl}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopyMcpUrl()}
              className="inline-flex items-center justify-center gap-2 rounded-xl bg-blue-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-blue-700 min-h-[44px] whitespace-nowrap"
            >
              {copiedUrl ? (
                <>
                  <Check className="h-4 w-4" aria-hidden="true" />
                  <span>Link Copied</span>
                </>
              ) : (
                <>
                  <Copy className="h-4 w-4" aria-hidden="true" />
                  <span>Copy Connector Link</span>
                </>
              )}
            </button>

            <a
              href={settings.museWebUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 dark:border-slate-700 px-4 py-2.5 text-sm font-medium text-slate-800 dark:text-slate-100 hover:bg-slate-50 dark:hover:bg-slate-800 min-h-[44px] whitespace-nowrap"
            >
              <span>Open Muse Web</span>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        </div>

        <ol className="grid grid-cols-1 md:grid-cols-3 gap-4 pt-4 border-t border-slate-100 dark:border-slate-800 text-sm text-slate-600 dark:text-slate-300">
          <li>
            <span className="font-semibold text-slate-900 dark:text-white">1. Copy Your Link</span>
            <p className="mt-1">Tap Copy Connector Link above to store your phone sync address.</p>
          </li>
          <li>
            <span className="font-semibold text-slate-900 dark:text-white">2. Paste in Muse Web</span>
            <p className="mt-1">In muse.ai, open Settings → Connectors → Add Custom Connector.</p>
          </li>
          <li>
            <span className="font-semibold text-slate-900 dark:text-white">3. Automatic Sync</span>
            <p className="mt-1">Status switches to Paired automatically and phone actions run live.</p>
          </li>
        </ol>
      </section>

      {/* Live Activity + Optional Developer Tester */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {showInspector && (
          <div className="lg:col-span-7 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
              Developer MCP Tool Tester
            </h2>

            <div>
              <label
                htmlFor="mcp-tool-select"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Phone Tool
              </label>
              <select
                id="mcp-tool-select"
                value={selectedTool}
                onChange={(e) => handleSelectTool(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 px-3.5 py-2.5 text-sm font-mono text-slate-900 dark:text-slate-100 min-h-[44px]"
              >
                {MUSE_MCP_TOOLS.map((tool) => (
                  <option key={tool.name} value={tool.name}>
                    {tool.name}
                  </option>
                ))}
              </select>
              <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                {MUSE_MCP_TOOLS.find((t) => t.name === selectedTool)?.description}
              </p>
            </div>

            <div>
              <label
                htmlFor="mcp-args-json"
                className="block text-xs font-medium text-slate-700 dark:text-slate-300 mb-1.5"
              >
                Arguments (JSON)
              </label>
              <textarea
                id="mcp-args-json"
                rows={4}
                value={argJson}
                onChange={(e) => setArgJson(e.target.value)}
                className="w-full rounded-xl border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-900 dark:text-slate-100"
              />
            </div>

            <button
              type="button"
              onClick={() => void handleRunMcpTool()}
              disabled={isTesting}
              className="inline-flex items-center gap-2 rounded-xl bg-slate-900 dark:bg-blue-600 px-5 py-2.5 text-sm font-semibold text-white min-h-[44px] disabled:opacity-50"
            >
              <Play className="h-4 w-4" aria-hidden="true" />
              <span>{isTesting ? 'Dispatching...' : 'Invoke MCP Tool'}</span>
            </button>

            {rpcOutput && (
              <div>
                <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1.5">
                  JSON-RPC 2.0 Response
                </p>
                <pre className="max-h-56 overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950 p-3 font-mono text-xs text-slate-800 dark:text-slate-200">
                  {rpcOutput}
                </pre>
              </div>
            )}
          </div>
        )}

        <div
          className={`${
            showInspector ? 'lg:col-span-5' : 'lg:col-span-12'
          } rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6`}
        >
          <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
            Recent Phone Sync Activity
          </h2>
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Capped at {settings.lowRamMaxLogEntries} events ({settings.lowRamMode ? 'Low-RAM limit' : 'Standard'})
          </p>

          <div className="mt-4 space-y-2.5 max-h-96 overflow-y-auto">
            {logs.length === 0 ? (
              <p className="text-sm text-slate-500 dark:text-slate-400">
                No sync actions yet. Once Muse Web pairs or runs a phone action from Launchpad, activity appears here.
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
