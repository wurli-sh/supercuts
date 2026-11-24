// Calls tools on an MCP server over Streamable HTTP (the HSP Agentic Payment MCP, or the local emulator).
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";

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

export async function mcpCaller(url: string, headers: Record<string, string> = {}): Promise<ToolCaller> {
  const client = new Client({ name: "supercuts", version: "0.0.0" });
  await client.connect(new StreamableHTTPClientTransport(new URL(url), { requestInit: { headers } }));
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
