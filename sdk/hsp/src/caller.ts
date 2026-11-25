// Calls tools on an MCP server over Streamable HTTP (the HSP Agentic Payment MCP, or the local emulator).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { FetchLike } from "@modelcontextprotocol/sdk/shared/transport.js";
import { ProxyAgent, fetch as undiciFetch } from "undici";

export interface ToolCaller {
  call(name: string, args: Record<string, unknown>): Promise<Record<string, unknown>>;
  listTools(): Promise<{ name: string; inputSchema: unknown }[]>;
  close(): Promise<void>;
}
export class HspToolError extends Error {
  readonly code?: string;
  constructor(message: string, code?: string) {
    super(message);
    this.code = code;
  }
}

/** Tool results arrive as structuredContent or as a JSON text block; both are read. */
export function parseToolResult(r: { content?: unknown; structuredContent?: unknown; isError?: boolean }): Record<string, unknown> {
  const text = Array.isArray(r.content) ? (r.content as { type: string; text?: string }[]).filter((c) => c.type === "text").map((c) => c.text).join("") : "";
  let body: Record<string, unknown> = (r.structuredContent as Record<string, unknown>) ?? {};
  if (!r.structuredContent && text) { try { body = JSON.parse(text); } catch { body = { text }; } }
  if (r.isError) throw new HspToolError(String(body.message ?? body.error ?? text ?? "tool error"), body.code == null ? undefined : String(body.code));
  return body;
}

/**
 * A fetch that sends every request through `proxyUrl` (an HTTP forward proxy, e.g. the SSH tunnel to the static-IP host),
 * or undefined when no proxy is set. HSP allowlists one fixed IP, so only HSP traffic is routed this way; other traffic
 * (RPC, relayer) stays direct.
 */
export function hspFetch(proxyUrl: string | undefined): FetchLike | undefined {
  if (!proxyUrl) return undefined;
  if (!/^https?:\/\//.test(proxyUrl)) throw new Error(`HSP_PROXY_URL must be an http(s) proxy URL, got ${proxyUrl}`);
  const dispatcher = new ProxyAgent(proxyUrl);
  return ((input, init) => undiciFetch(input as never, { ...(init as object), dispatcher } as never)) as FetchLike;
}

export async function mcpCaller(url: string, headers: Record<string, string> = {}, proxyUrl = process.env.HSP_PROXY_URL): Promise<ToolCaller> {
  const client = new Client({ name: "supercuts", version: "0.0.0" });
  const target = new URL(url);
  // A local MCP (the emulator) is never sent through the remote egress proxy, even when HSP_PROXY_URL is exported.
  const loopback = ["127.0.0.1", "localhost", "[::1]"].includes(target.hostname);
  await client.connect(new StreamableHTTPClientTransport(target, { requestInit: { headers }, fetch: loopback ? undefined : hspFetch(proxyUrl) }));
  return {
    async call(name, args) {
      return parseToolResult(await client.callTool({ name, arguments: args }) as never);
    },
    async listTools() {
      return (await client.listTools()).tools.map((t) => ({ name: t.name, inputSchema: t.inputSchema }));
    },
    close: () => client.close(),
  };
}
