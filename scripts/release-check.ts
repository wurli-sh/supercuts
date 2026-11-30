// pnpm release:check: read-only rehearsal of the npm release (D-45). Packs every publishable package exactly as
// `pnpm publish` would, installs the tarballs into a clean project outside the workspace, then checks that every
// package imports, the `supercuts` and `supercuts-mcp` bins run, and that no version is already on the registry.
// Publishes nothing. Prints JSON; exit 1 on any failure.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

export const PUBLISHED = ["sdk/core", "sdk/store", "sdk/shielded", "sdk/transport", "sdk/evm", "sdk/hsp", "sdk/prover", "sdk/coordinator", "mcp-server", "packaging/supercuts-cli"];
const root = resolve(import.meta.dirname, "..");
const env = { ...process.env, PATH: `${dirname(process.execPath)}:${process.env.PATH}` };
const work = mkdtempSync(join(tmpdir(), "sc-release-"));
const tgz = join(work, "tgz");
const app = join(work, "app");
const checks: { name: string; ok: boolean; detail?: string }[] = [];
const warnings: string[] = [];
const check = async (name: string, fn: () => unknown | Promise<unknown>) => {
  try {
    const d = await fn();
    checks.push({ name, ok: true, ...(d === undefined ? {} : { detail: String(d) }) });
  } catch (e) {
    checks.push({ name, ok: false, detail: (e as Error).message.split("\n").slice(0, 3).join(" ") });
  }
};
const run = (cmd: string, args: string[], cwd: string) => execFileSync(cmd, args, { cwd, env, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });

const pkgs = PUBLISHED.map((d) => ({ dir: d, ...(JSON.parse(readFileSync(join(root, d, "package.json"), "utf8")) as { name: string; version: string; private?: boolean }) }));
try {
  for (const p of pkgs) await check(`publishable ${p.name}@${p.version}`, () => { if (p.private) throw new Error("private: true"); });
  await check("versions free on npm", async () => {
    const taken: string[] = [];
    for (const p of pkgs) {
      const r = await fetch(`https://registry.npmjs.org/${p.name.replace("/", "%2f")}/${p.version}`, { signal: AbortSignal.timeout(15_000) });
      if (r.status === 200) taken.push(`${p.name}@${p.version}`);
    }
    if (taken.length) throw new Error(`already published: ${taken.join(", ")}`);
  });
  // Proving keys must be downloadable anonymously, or buyers cannot prove. A warning, not a failure: the owner makes the
  // repo public separately (D-45).
  const artifacts = JSON.parse(readFileSync(join(root, "config/artifacts.json"), "utf8")) as { release: { private: boolean; assets: Record<string, { url: string }> } };
  const unreachable: string[] = [];
  for (const [name, a] of Object.entries(artifacts.release.assets)) {
    const r = await fetch(a.url, { method: "HEAD", redirect: "follow", signal: AbortSignal.timeout(15_000) }).catch(() => undefined);
    if (!r?.ok) unreachable.push(`${name} (${r?.status ?? "network error"})`);
  }
  if (unreachable.length || artifacts.release.private)
    warnings.push(`proving keys not public: ${unreachable.length ? `${unreachable.length}/${Object.keys(artifacts.release.assets).length} unreachable anonymously` : "reachable"}; release.private=${artifacts.release.private}. Make the release public, then set release.private=false in config/artifacts.json.`);
  await check("child.js next to the prover bundle", () => {
    const dist = join(root, "sdk/prover/dist");
    run("pnpm", ["run", "build"], join(root, "sdk/prover"));
    const holder = readdirSync(dist).filter((f) => f.endsWith(".js") && readFileSync(join(dist, f), "utf8").includes("child.js"));
    if (!holder.length || !readdirSync(dist).includes("child.js")) throw new Error(`child.js missing or not referenced from dist/ root (${holder.join(",")})`);
  });
  for (const p of pkgs) await check(`pack ${p.name}`, () => { run("pnpm", ["pack", "--pack-destination", tgz], join(root, p.dir)); });

  const files = readdirSync(tgz);
  const map = Object.fromEntries(pkgs.map((p) => [p.name, `file:${join(tgz, files.find((f) => f === `${p.name.slice(1).replace("/", "-")}-${p.version}.tgz`)!)}`]));
  mkdirSync(app);
  writeFileSync(join(app, "package.json"), JSON.stringify({ name: "release-check", private: true, type: "module", dependencies: map }));
  writeFileSync(join(app, "pnpm-workspace.yaml"), `overrides:\n${Object.entries(map).map(([k, v]) => `  "${k}": "${v}"`).join("\n")}\nallowBuilds:\n  blake-hash: false\n`);
  await check("install tarballs in a clean project", () => { run("pnpm", ["install"], app); });

  writeFileSync(join(app, "imports.mjs"), pkgs.map((p, i) => `import * as m${i} from "${p.name}"; if (!Object.keys(m${i}).length) throw new Error("${p.name}: no exports");`).join("\n"));
  await check("every package imports", () => { run(process.execPath, ["imports.mjs"], app); });
  await check("supercuts --version", () => run(join(app, "node_modules/.bin/supercuts"), ["--version"], app).trim());
  const home = join(work, "auditor");
  await check("supercuts init (auditor, hsk-mainnet, bundled deployment)", () => {
    const r = JSON.parse(run(join(app, "node_modules/.bin/supercuts"), ["init", "--role", "auditor", "--home", home, "--network", "hsk-mainnet", "--relayer", "https://supercuts-seoul-relayer-mainnet.onrender.com"], app));
    if (!r.created) throw new Error(JSON.stringify(r));
  });
  await check("supercuts-mcp initialize + tools/list", () => new Promise<string>((ok, fail) => {
    const c = spawn(join(app, "node_modules/.bin/supercuts-mcp"), [], { cwd: app, env: { ...env, SUPERCUTS_ROLE: "auditor", SUPERCUTS_HOME: home } });
    let out = "";
    const t = setTimeout(() => { c.kill(); fail(new Error(`timeout; got ${out.slice(0, 200)}`)); }, 60_000);
    c.stdout.on("data", (d) => {
      out += d;
      const tools = out.split("\n").filter(Boolean).map((l) => JSON.parse(l)).find((m) => m.id === 2)?.result?.tools;
      if (tools) { clearTimeout(t); c.kill(); ok(tools.map((x: { name: string }) => x.name).join(",")); }
    });
    c.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "release-check", version: "0" } } })}\n`);
    c.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", method: "notifications/initialized" })}\n`);
    c.stdin.write(`${JSON.stringify({ jsonrpc: "2.0", id: 2, method: "tools/list" })}\n`);
  }));
} finally {
  rmSync(work, { recursive: true, force: true });
}
for (const c of checks) console.error(`${c.ok ? "PASS" : "FAIL"}  ${c.name}${c.detail ? `  (${c.detail})` : ""}`);
for (const w of warnings) console.error(`WARN  ${w}`);
const ok = checks.every((c) => c.ok);
console.log(JSON.stringify({ ok, failed: checks.filter((c) => !c.ok), warnings }, null, 2));
process.exit(ok ? 0 : 1);
