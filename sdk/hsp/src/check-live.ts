// pnpm --filter @supercuts-seoul/hsp check:live  -- lists the HSP tools and chain config; makes no orders.
// One request per run, no retries (the HSP guide says not to retry a blocked endpoint). WARP must be off.
import { writeFileSync, mkdirSync } from "node:fs";
import { resolve } from "node:path";
import { mcpCaller } from "./caller.ts";

const url = process.env.HSP_MCP_URL ?? "https://mcp-qa.hashkeymerchant.com/";
const caller = await mcpCaller(url);
const tools = await caller.listTools();
const config = await caller.call("get_chain_config", {});
await caller.close();
const date = new Date().toISOString().slice(0, 10);
const dir = resolve(import.meta.dirname, "../../../docs/evidence");
mkdirSync(dir, { recursive: true });
writeFileSync(resolve(dir, `hsp-tools-${date}.json`), JSON.stringify({ url, date, tools, chainConfig: config }, null, 2) + "\n");
console.log(JSON.stringify({ ok: true, tools: tools.map((t) => t.name) }));
