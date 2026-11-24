// Minimal stateless Streamable-HTTP host for an McpServer factory (one server+transport per request).
import { createServer, type IncomingMessage, type Server } from "node:http";
import { timingSafeEqual } from "node:crypto";
import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";

async function readJson(req: IncomingMessage): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const c of req) chunks.push(c as Buffer);
  return chunks.length ? JSON.parse(Buffer.concat(chunks).toString("utf8")) : undefined;
}
const safeEq = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

export async function serveMcpHttp(make: () => McpServer, opts: { host?: string; port?: number; path?: string; bearer?: string; health?: () => Promise<unknown> } = {}): Promise<{ url: string; server: Server; close(): Promise<void> }> {
  const host = opts.host ?? "127.0.0.1";
  const path = opts.path ?? "/mcp";
  if (host !== "127.0.0.1" && host !== "localhost" && !opts.bearer) throw new Error("binding beyond localhost needs a bearer token");
  const server = createServer(async (req, res) => {
    try {
      const url = new URL(req.url ?? "/", "http://x");
      if (url.pathname === "/health") {
        res.writeHead(200, { "content-type": "application/json" }).end(JSON.stringify({ ok: true, ...(opts.health ? { detail: await opts.health() } : {}) }));
        return;
      }
      if (url.pathname !== path) { res.writeHead(404).end(); return; }
      // DNS-rebinding guard: browsers send Origin; local MCP clients do not. Host must be the bound address.
      if (req.headers.origin) { res.writeHead(403).end(); return; }
      if (!opts.bearer && !/^(127\.0\.0\.1|localhost)(:\d+)?$/.test(String(req.headers.host ?? ""))) { res.writeHead(403).end(); return; }
      if (opts.bearer && !safeEq(String(req.headers.authorization ?? ""), `Bearer ${opts.bearer}`)) { res.writeHead(401).end(); return; }
      if (req.method !== "POST") { res.writeHead(405).end(); return; }
      const mcp = make();
      const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
      res.on("close", () => { void transport.close(); void mcp.close(); });
      await mcp.connect(transport);
      await transport.handleRequest(req, res, await readJson(req));
    } catch (e) {
      if (!res.headersSent) res.writeHead(500, { "content-type": "application/json" }).end(JSON.stringify({ error: (e as Error).message }));
    }
  });
  await new Promise<void>((r) => server.listen(opts.port ?? 0, host, r));
  const { port } = server.address() as { port: number };
  return { url: `http://${host}:${port}${path}`, server, close: () => new Promise((r) => server.close(() => r())) };
}
