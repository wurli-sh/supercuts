// pnpm hsp:access [--confirmed]
// Makes exactly ONE session against HSP's QA MCP (listTools + get_chain_config, via sdk/hsp check:live) and never loops:
// the HSP guide says not to retry a blocked endpoint (plan §0 rule 4, AGENTS.md).
// Preconditions, checked before any HSP traffic:
//   - Cloudflare WARP is not connected (otherwise traffic exits from a Cloudflare IP and HSP answers 403);
//   - HSP_ALLOWLISTED_IP is set (the IP on HSP's QA access sheet) and equals the egress IPv4. Required: the ISP hands out
//     dynamic addresses, so calling from any other IP is a guaranteed, pointless 403;
//   - no earlier attempt got a 403, from any IP, unless --confirmed (HSP confirmed the allowlist since).
// The outcome is remembered in build/hsp-access-last.json (git-ignored).
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { out, root } from "./lib/ops.ts";

const confirmed = process.argv.includes("--confirmed");
const stateFile = resolve(root, "build/hsp-access-last.json");

let warp = "not installed";
try { warp = execFileSync("warp-cli", ["status"], { encoding: "utf8", timeout: 10_000 }); } catch { /* absent */ }
if (/Status update:\s*Connected/i.test(warp)) out({ ok: false, called: false, error: "Cloudflare WARP is connected; run `warp-cli disconnect` first" }, false);

let ip = "";
try { ip = (await (await fetch("https://api.ipify.org", { signal: AbortSignal.timeout(10_000) })).text()).trim(); } catch { /* offline */ }
if (!/^\d{1,3}(\.\d{1,3}){3}$/.test(ip)) out({ ok: false, called: false, error: "could not read the egress IPv4 (offline?)" }, false);
const expected = process.env.HSP_ALLOWLISTED_IP;
if (!expected) out({ ok: false, called: false, egressIpv4: ip, error: "set HSP_ALLOWLISTED_IP to the IP on HSP's QA access sheet" }, false);
if (expected !== ip) out({ ok: false, called: false, egressIpv4: ip, error: `egress IP ${ip} != allowlisted ${expected}: update HSP's QA access sheet first` }, false);

const last = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
if (last?.status === 403 && !confirmed)
  out({ ok: false, called: false, egressIpv4: ip, last, error: "an earlier attempt got 403; not retrying. Re-run with --confirmed once HSP confirms the allowlist" }, false);

const r = spawnSync(process.execPath, ["src/check-live.ts"], { cwd: resolve(root, "sdk/hsp"), encoding: "utf8", timeout: 120_000 });
const text = `${r.stdout}\n${r.stderr}`;
const status = r.status === 0 ? 200 : Number(text.match(/\bcode:\s*(\d{3})\b/)?.[1] ?? text.match(/HTTP\s*(\d{3})/)?.[1] ?? 0) || null;
const result = { at: new Date().toISOString(), egressIpv4: ip, status, ok: r.status === 0 };
mkdirSync(resolve(root, "build"), { recursive: true });
writeFileSync(stateFile, JSON.stringify(result, null, 2) + "\n");
out(r.status === 0
  ? { ...result, called: true, evidence: `docs/evidence/hsp-tools-${result.at.slice(0, 10)}.json`, output: r.stdout.trim().split("\n").at(-1) }
  : { ...result, called: true, error: status === 403 ? "HTTP 403: not allowlisted (yet). Stop; ask the owner/HSP. Do not retry." : text.trim().split("\n").slice(-4).join("\n") }, r.status === 0);
