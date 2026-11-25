// pnpm hsp:access [--confirmed]
// Makes exactly ONE session against HSP's QA MCP (listTools + get_chain_config, via sdk/hsp check:live) and never loops:
// the HSP guide says not to retry a blocked endpoint (plan §0 rule 4, AGENTS.md).
// With HSP_PROXY_SSH=user@host (D-38) the session goes through an SSH tunnel to the static-IP egress host; without it,
// directly from this machine (D-32).
// Preconditions, checked before any HSP traffic:
//   - direct mode only: Cloudflare WARP is not connected (otherwise traffic exits from a Cloudflare IP and HSP answers 403);
//   - HSP_ALLOWLISTED_IP is set (the IP on HSP's QA access sheet) and equals the IPv4 HSP will see (the egress host's IP
//     through the tunnel, else this machine's). Calling from any other IP is a guaranteed, pointless 403;
//   - no earlier attempt got a 403, from any IP, unless --confirmed (HSP confirmed the allowlist since).
// The outcome is remembered in build/hsp-access-last.json (git-ignored).
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { out, root } from "./lib/ops.ts";
import { egressIpv4, openTunnel, type Tunnel } from "./lib/hsp-tunnel.ts";

const confirmed = process.argv.includes("--confirmed");
const stateFile = resolve(root, "build/hsp-access-last.json");

const via = process.env.HSP_PROXY_SSH || null;
let tunnel: Tunnel | undefined;
const done = (o: Record<string, unknown>, ok: boolean) => { tunnel?.close(); out({ via: via ?? "direct", ...o }, ok); };

// Close the tunnel on every way out, including an uncaught throw or Ctrl-C, so no ssh -L is left running.
process.on("exit", () => tunnel?.close());
for (const sig of ["SIGINT", "SIGTERM"] as const) process.on(sig, () => process.exit(130));

if (via) {
  try { tunnel = await openTunnel(via); } catch (e) { done({ ok: false, called: false, error: (e as Error).message }, false); }
} else {
  let warp = "not installed";
  try { warp = execFileSync("warp-cli", ["status"], { encoding: "utf8", timeout: 10_000 }); } catch { /* absent */ }
  if (/Status update:\s*Connected/i.test(warp)) done({ ok: false, called: false, error: "Cloudflare WARP is connected; run `warp-cli disconnect` first" }, false);
}

const ip = await egressIpv4(tunnel?.proxyUrl);
if (!ip) done({ ok: false, called: false, error: `could not read the egress IPv4 (${via ? "tunnel or proxy down?" : "offline?"})` }, false);
const expected = process.env.HSP_ALLOWLISTED_IP;
if (!expected) done({ ok: false, called: false, egressIpv4: ip, error: "set HSP_ALLOWLISTED_IP to the IP on HSP's QA access sheet" }, false);
if (expected !== ip) done({ ok: false, called: false, egressIpv4: ip, error: `egress IP ${ip} != allowlisted ${expected}: update HSP's QA access sheet first` }, false);

const last = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, "utf8")) : null;
if (last?.status === 403 && !confirmed)
  done({ ok: false, called: false, egressIpv4: ip, last, error: "an earlier attempt got 403; not retrying. Re-run with --confirmed once HSP confirms the allowlist" }, false);

const r = spawnSync(process.execPath, ["src/check-live.ts"], { cwd: resolve(root, "sdk/hsp"), encoding: "utf8", timeout: 120_000,
  env: { ...process.env, HSP_PROXY_URL: tunnel?.proxyUrl ?? "" } });
const text = `${r.stdout}\n${r.stderr}`;
const status = r.status === 0 ? 200 : Number(text.match(/\bcode:\s*(\d{3})\b/)?.[1] ?? text.match(/HTTP\s*(\d{3})/)?.[1] ?? 0) || null;
const result = { at: new Date().toISOString(), egressIpv4: ip, via: via ?? "direct", status, ok: r.status === 0 };
mkdirSync(resolve(root, "build"), { recursive: true });
writeFileSync(stateFile, JSON.stringify(result, null, 2) + "\n");
done(r.status === 0
  ? { ...result, called: true, evidence: `docs/evidence/hsp-tools-${result.at.slice(0, 10)}.json`, output: r.stdout.trim().split("\n").at(-1) }
  : { ...result, called: true, error: status === 403 ? "HTTP 403: not allowlisted (yet). Stop; ask the owner/HSP. Do not retry." : text.trim().split("\n").slice(-4).join("\n") }, r.status === 0);
