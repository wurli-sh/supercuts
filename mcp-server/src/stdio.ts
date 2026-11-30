#!/usr/bin/env node
// supercuts-mcp (stdio). Env: SUPERCUTS_ROLE=buyer|seller|auditor, SUPERCUTS_HOME=<agent home>.
// Optional: SUPERCUTS_MCP_HTTP=1 serves streamable HTTP on /mcp instead (127.0.0.1 unless SUPERCUTS_MCP_HOST + SUPERCUTS_MCP_TOKEN).
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Role } from "@supercuts-seoul/core";
import { openAgent } from "@supercuts-seoul/coordinator";
import { createProver, ensureArtifacts, defaultArtifactsDir } from "@supercuts-seoul/prover";
import { serveMcpHttp } from "@supercuts-seoul/hsp";
import { createMcpServer } from "./server.ts";

const role = process.env.SUPERCUTS_ROLE as Role;
if (!["buyer", "seller", "auditor"].includes(role)) throw new Error("SUPERCUTS_ROLE must be buyer, seller or auditor");
const home = process.env.SUPERCUTS_HOME;
if (!home) throw new Error("SUPERCUTS_HOME required");
const log = (e: string, d?: Record<string, unknown>) => process.stderr.write(`${JSON.stringify({ e, ...d })}\n`);
const prover = role === "buyer"
  ? createProver({ dir: process.env.SUPERCUTS_SKIP_INSTALL ? defaultArtifactsDir() : await ensureArtifacts({ baseUrl: process.env.SUPERCUTS_ARTIFACTS_URL }), kind: (process.env.SUPERCUTS_PROVER as "snarkjs") ?? "snarkjs", rapidsnarkBin: process.env.RAPIDSNARK_PATH })
  : undefined;
const agent = await openAgent(home, { prover, log });
if (process.env.SUPERCUTS_MCP_HTTP) {
  const srv = await serveMcpHttp(() => createMcpServer(role, agent), { host: process.env.SUPERCUTS_MCP_HOST ?? "127.0.0.1", port: Number(process.env.SUPERCUTS_MCP_PORT ?? 0), bearer: process.env.SUPERCUTS_MCP_TOKEN });
  log("mcp-http", { url: srv.url });
} else {
  await createMcpServer(role, agent).connect(new StdioServerTransport());
}
