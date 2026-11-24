// Connects to the Supercuts MCP server the way any external agent framework would: a stdio subprocess.
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";

export interface ToolClient { call<T = Record<string, unknown>>(name: string, args?: Record<string, unknown>): Promise<T>; tools(): Promise<string[]>; close(): Promise<void> }
const server = resolve(import.meta.dirname, "../../mcp-server/src/stdio.ts");

export async function connect(role: "buyer" | "seller" | "auditor", home: string, env: Record<string, string> = {}): Promise<ToolClient> {
  const client = new Client({ name: `reference-${role}`, version: "0.0.0" });
  const transport = new StdioClientTransport({
    command: process.execPath, args: [server],
    env: { ...(process.env as Record<string, string>), ...env, SUPERCUTS_ROLE: role, SUPERCUTS_HOME: home }, stderr: "pipe",
  });
  let stderr = "";
  transport.stderr?.on("data", (d) => { stderr = (stderr + d).slice(-4000); });
  await client.connect(transport);
  return {
    async call(name, args = {}) {
      const r = (await client.callTool({ name, arguments: args }, undefined, { timeout: 600_000 })) as { isError?: boolean; content: { text: string }[]; structuredContent?: unknown };
      if (r.isError) throw new Error(`${name}: ${r.content.map((c) => c.text).join(" ")}${stderr ? ` | ${stderr.split("\n").slice(-3).join(" ")}` : ""}`);
      return r.structuredContent as never;
    },
    async tools() { return (await client.listTools()).tools.map((t) => t.name); },
    close: () => client.close(),
  };
}
