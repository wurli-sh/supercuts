// pnpm demo:record [--url <site>] (H-7): raw material for the demo video, into demo/ (git-ignored).
// Records with agent-browser (D-33): a scroll-through video of the landing, explorer and docs pages, a still of the
// explorer's shielded-vs-public ledger, and Blockscout stills of the mainnet pool once it exists. Terminal recordings of
// e2e:testnet and e2e:mainnet need those runs' evidence; until then they are listed under "missing". Prints JSON; exits
// non-zero while anything is missing. The human adds a voice-over and uploads.
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const argv = process.argv.slice(2);
const base = (argv.includes("--url") ? argv[argv.indexOf("--url") + 1] : "https://supercuts-seoul-web.vercel.app").replace(/\/$/, "");
const out = resolve(root, "demo");
mkdirSync(out, { recursive: true });
const SESSION = `sc-demo-${process.pid}`;
const ab = (...a) => execFileSync("agent-browser", ["--session", SESSION, ...a], { encoding: "utf8", timeout: 180_000 });
const made = [];
const missing = [];

async function ok(url) {
  try { return (await fetch(url, { signal: AbortSignal.timeout(60_000) })).ok; } catch { return false; }
}
/** Smooth scroll to the bottom and back over ~`ms`, so scroll-triggered figures play on camera. */
const SCROLL = (ms) => `new Promise(async r => { const h = document.documentElement.scrollHeight - innerHeight; for (let i = 0; i <= 60; i++) { scrollTo({ top: h * i / 60 }); await new Promise(t => setTimeout(t, ${Math.round(ms / 60)})); } r(true); })`;

try {
  ab("set", "viewport", "1440", "900");
  for (const [path, name, ms] of [["/", "landing", 22_000], ["/explorer", "explorer", 14_000], ["/docs", "docs", 26_000]]) {
    const url = `${base}${path}`;
    if (!(await ok(url))) { missing.push(`${name}: ${url} is not reachable (deploy the site first)`); continue; }
    const file = resolve(out, `${name}.webm`);
    ab("open", url);
    ab("wait", "--load", "networkidle");
    ab("record", "start", file);
    ab("wait", "1500");
    ab("eval", SCROLL(ms));
    ab("wait", "1500");
    ab("record", "stop");
    made.push(`demo/${name}.webm`);
  }
  if (await ok(`${base}/explorer`)) {
    ab("open", `${base}/explorer`);
    ab("wait", "--load", "networkidle");
    ab("screenshot", "--full", resolve(out, "explorer-ledger.png"));
    made.push("demo/explorer-ledger.png");
  }

  // Blockscout contrast: the mainnet pool (shielded) next to a public USDC.e transfer. Needs the mainnet deployment.
  const networks = JSON.parse(readFileSync(resolve(root, "config/networks.json"), "utf8")).networks;
  const mainnet = resolve(root, "config/deployments/hsk-mainnet.json");
  if (existsSync(mainnet)) {
    const d = JSON.parse(readFileSync(mainnet, "utf8"));
    const ex = networks["hsk-mainnet"].explorer;
    for (const [name, url] of [["blockscout-pool", `${ex}/address/${d.pool}`], ["blockscout-asset", `${ex}/token/${d.asset}`]]) {
      ab("open", url);
      ab("wait", "--load", "networkidle");
      ab("screenshot", resolve(out, `${name}.png`));
      made.push(`demo/${name}.png`);
    }
  } else missing.push("Blockscout stills: no hsk-mainnet deployment yet");
} finally {
  try { ab("close"); } catch { /* already closed */ }
}

const evidence = readdirSync(resolve(root, "docs/evidence"));
for (const [net, cmd] of [["hsp-testnet", "e2e:testnet"], ["hsk-mainnet", "e2e:mainnet"]]) {
  if (!evidence.some((f) => f.startsWith(`e2e-${net}-`))) missing.push(`terminal recording of ${cmd}: no ${cmd} evidence yet (for example \`asciinema rec demo/${cmd.replace(":", "-")}.cast -c "pnpm ${cmd}"\`)`);
}
writeFileSync(resolve(out, "README.md"), ["# Demo raw material", "", `Recorded from ${base} on ${new Date().toISOString()}.`, "", ...made.map((m) => `- ${m.replace("demo/", "")}`), "", ...(missing.length ? ["Missing:", "", ...missing.map((m) => `- ${m}`), ""] : [])].join("\n"));
console.log(JSON.stringify({ ok: missing.length === 0, base, made, missing }, null, 2));
process.exit(missing.length === 0 ? 0 : 1);
