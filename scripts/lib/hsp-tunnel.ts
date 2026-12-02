// SSH tunnel to the static-IP HSP egress host (docs/decisions.md, D-38). HSP allowlists one fixed IP; the home ISP's IP
// is dynamic, so HSP calls go out through tinyproxy on that host (bound to its 127.0.0.1:8888, reachable only via SSH).
//   HSP_PROXY_SSH  user@host of the egress host (unset = call HSP directly, the old D-32 path)
//   HSP_PROXY_KEY  SSH private key (default ~/.ssh/supercuts_hsp_proxy)
import { execFileSync, spawn } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { createServer, connect } from "node:net";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { hspFetch } from "@supercuts-seoul/hsp";

export type Tunnel = { proxyUrl: string; close(): void };

const freePort = () => new Promise<number>((ok, no) => {
  const s = createServer().once("error", no).listen(0, "127.0.0.1", () => { const p = (s.address() as { port: number }).port; s.close(() => ok(p)); });
});
const canConnect = (port: number) => new Promise<boolean>((ok) => {
  const c = connect(port, "127.0.0.1").once("connect", () => { c.destroy(); ok(true); }).once("error", () => ok(false));
});

/** Opens `ssh -N -L <free port>:127.0.0.1:8888` to `target`; resolves once the local port accepts connections. */
export async function openTunnel(target: string, key = process.env.HSP_PROXY_KEY ?? resolve(homedir(), ".ssh/supercuts_hsp_proxy")): Promise<Tunnel> {
  if (!/^[\w.-]+@[\w.-]+$/.test(target)) throw new Error(`HSP_PROXY_SSH must look like user@host, got ${target}`);
  const port = await freePort();
  const ssh = spawn("ssh", ["-N", "-i", key, "-o", "BatchMode=yes", "-o", "ExitOnForwardFailure=yes", "-o", "ConnectTimeout=10",
    "-o", "ServerAliveInterval=15", "-L", `${port}:127.0.0.1:8888`, target], { stdio: ["ignore", "ignore", "pipe"] });
  let stderr = "";
  let spawnError: Error | undefined;
  ssh.stderr.on("data", (d) => { stderr += d; });
  ssh.on("error", (e) => { spawnError = e; }); // e.g. ENOENT when ssh is not installed
  const close = () => { if (ssh.exitCode === null) ssh.kill(); };
  for (const end = Date.now() + 20_000; Date.now() < end;) {
    if (spawnError) throw new Error(`could not start ssh: ${spawnError.message}`);
    if (ssh.exitCode !== null) throw new Error(`ssh tunnel to ${target} exited: ${stderr.trim() || `code ${ssh.exitCode}`}`);
    if (await canConnect(port)) return { proxyUrl: `http://127.0.0.1:${port}`, close };
    await new Promise((r) => setTimeout(r, 250));
  }
  close();
  throw new Error(`ssh tunnel to ${target} did not come up in 20 s: ${stderr.trim()}`);
}

/** The public IPv4 that HTTPS requests leave from: through `proxyUrl` if given, else directly. "" when unreachable. */
export async function egressIpv4(proxyUrl?: string): Promise<string> {
  const f = hspFetch(proxyUrl) ?? fetch;
  try {
    const ip = (await (await f("https://api.ipify.org", { signal: AbortSignal.timeout(10_000) })).text()).trim();
    return /^\d{1,3}(\.\d{1,3}){3}$/.test(ip) ? ip : "";
  } catch { return ""; }
}

/** Refuses to touch HSP unless `pnpm hsp:access` succeeded from the same egress IP. With HSP_PROXY_SSH (D-38) it opens the
 *  tunnel and sets HSP_PROXY_URL, so every HSP call in this process (and in agents it spawns) leaves from the static IP.
 *  Returns the tunnel to close at the end of the run. */
export async function hspPreflight(root: string): Promise<Tunnel | undefined> {
  const f = resolve(root, "build/hsp-access-last.json");
  const last = existsSync(f) ? JSON.parse(readFileSync(f, "utf8")) : null;
  if (last?.ok !== true) throw new Error("run `HSP_ALLOWLISTED_IP=<ip> pnpm hsp:access` successfully first; not calling HSP before access is confirmed");
  let tunnel: Tunnel | undefined;
  const via = process.env.HSP_PROXY_SSH;
  if (via) {
    tunnel = await openTunnel(via);
    process.env.HSP_PROXY_URL = tunnel.proxyUrl;
  } else {
    let warp = "";
    try { warp = execFileSync("warp-cli", ["status"], { encoding: "utf8", timeout: 10_000 }); } catch { /* not installed */ }
    if (/Status update:\s*Connected/i.test(warp)) throw new Error("Cloudflare WARP is connected; HSP would answer 403. Run `warp-cli disconnect`.");
  }
  const ip = await egressIpv4(tunnel?.proxyUrl);
  if (ip !== last.egressIpv4) { tunnel?.close(); throw new Error(`HSP egress IP is ${ip || "unknown"}, but hsp:access succeeded from ${last.egressIpv4}; not calling HSP`); }
  return tunnel;
}
