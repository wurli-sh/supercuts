#!/usr/bin/env node
// Landing and explorer e2e, driven by agent-browser (D-33). Plan P3.3 + P3.4.
//
//   pnpm --filter @supercuts/web e2e                 starts `next start` on :3311 with SC_EXPLORER_FIXTURE=1 (needs a build)
//   pnpm --filter @supercuts/web e2e --url <base>    checks a running site (local or the Vercel URL); live chain data
//   --no-screenshots                                 skip writing web/e2e/screenshots/
//
// Each check prints PASS/FAIL; the exit code is 1 if any check fails. Uses its own agent-browser session.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const webDir = resolve(here, "..");
const shotsDir = resolve(here, "screenshots");
const argv = process.argv.slice(2);
const flag = (n) => (argv.includes(`--${n}`) ? argv[argv.indexOf(`--${n}`) + 1] : undefined);
const shots = !argv.includes("--no-screenshots");
const SESSION = `sc-e2e-${process.pid}`;
const WIDTHS = [375, 768, 1440];

const LANDING_HEADINGS = ["Private deals between agents", "Two ways to pay", "What the chain sees", "How it works", "For developers", "Verify it"];

/** Runs one agent-browser command with --json and returns its `data`, throwing on failure. */
function ab(...args) {
  const out = execFileSync("agent-browser", ["--session", SESSION, "--json", ...args], { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 120_000 });
  const parsed = JSON.parse(out.trim().split("\n").filter(Boolean).at(-1));
  if (!parsed.success) throw new Error(`agent-browser ${args.join(" ")}: ${parsed.error ?? out}`);
  return parsed.data;
}
const evalJs = (js) => ab("eval", js).result;

const results = [];
function check(name, fn) {
  try {
    const detail = fn();
    results.push({ name, ok: true });
    console.log(`PASS  ${name}${detail ? `  (${detail})` : ""}`);
  } catch (e) {
    results.push({ name, ok: false, error: e.message });
    console.log(`FAIL  ${name}\n      ${e.message.split("\n")[0]}`);
  }
}
function assert(cond, msg) {
  if (!cond) throw new Error(msg);
}

async function waitFor(url, ms = 60_000) {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    try {
      if ((await fetch(url)).ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`${url} did not come up in ${ms / 1000}s`);
}

/** Errors and console messages are per session; clear them so each check sees only its own page. */
function clearLogs() {
  ab("errors", "--clear");
  ab("console", "--clear");
}

function open(url) {
  ab("open", url);
  clearLogs();
  ab("reload");
  ab("wait", "--load", "networkidle");
}

function pageChecks(base, path, label) {
  const url = new URL(path, base).href;
  open(url);
  check(`${label}: no page errors`, () => {
    const errs = ab("errors").errors;
    assert(errs.length === 0, JSON.stringify(errs).slice(0, 300));
  });
  check(`${label}: no console errors`, () => {
    const bad = ab("console").messages.filter((m) => m.type === "error");
    assert(bad.length === 0, bad.map((m) => m.text).join(" | ").slice(0, 300));
  });
  check(`${label}: no serious or critical axe violations`, () => {
    const a = ab("a11y");
    const bad = a.violations.filter((v) => v.impact === "serious" || v.impact === "critical");
    assert(bad.length === 0, bad.map((v) => `${v.id} x${v.nodes.length}`).join(", "));
    return `axe ${a.axeVersion}, ${a.counts.passes} passes`;
  });
  for (const w of WIDTHS) {
    ab("set", "viewport", String(w), "900");
    ab("reload");
    ab("wait", "--load", "networkidle");
    check(`${label}: no horizontal scroll at ${w}px`, () => {
      const [sw, iw] = evalJs("[document.documentElement.scrollWidth, innerWidth]");
      assert(sw <= iw, `scrollWidth ${sw} > innerWidth ${iw}`);
    });
    if (shots) {
      ab("wait", "1500");
      ab("screenshot", "--full", resolve(shotsDir, `${label}-${w}.png`));
    }
  }
  ab("set", "viewport", "1440", "900");
}

async function main() {
  let base = flag("url");
  let server;
  if (!base) {
    const port = 3311;
    base = `http://localhost:${port}`;
    server = spawn("pnpm", ["exec", "next", "start", "--port", String(port)], { cwd: webDir, env: { ...process.env, SC_EXPLORER_FIXTURE: "1" }, stdio: "ignore" });
    await waitFor(base);
  }
  const fixture = !flag("url");
  if (shots) mkdirSync(shotsDir, { recursive: true });
  console.log(`e2e against ${base}${fixture ? " (explorer fixture mode)" : ""}, session ${SESSION}\n`);

  try {
    // ---- landing
    pageChecks(base, "/", "landing");
    check("landing: every section heading is present", () => {
      const hs = evalJs("[...document.querySelectorAll('h1,h2')].map(h => h.textContent.replace(/\\s+/g, ' ').trim())");
      const missing = LANDING_HEADINGS.filter((h) => !hs.includes(h));
      assert(missing.length === 0, `missing: ${missing.join(", ")}`);
    });
    check("landing: every internal link resolves", () => {
      const links = evalJs("[...new Set([...document.querySelectorAll('a[href]')].map(a => a.href))]");
      const origin = new URL(base).origin;
      const internal = links.filter((h) => new URL(h).origin === origin);
      const bad = [];
      for (const h of internal) {
        const u = new URL(h);
        if (u.hash && u.pathname === "/") {
          if (!evalJs(`!!document.getElementById(${JSON.stringify(u.hash.slice(1))})`)) bad.push(`${u.hash} (no element)`);
        }
        const status = Number(execFileSync("curl", ["-s", "-o", "/dev/null", "-w", "%{http_code}", "-m", "60", u.origin + u.pathname + u.search], { encoding: "utf8" }));
        if (status !== 200) bad.push(`${u.pathname}${u.search} -> ${status}`);
      }
      assert(bad.length === 0, bad.join(", "));
      return `${internal.length} internal, ${links.length - internal.length} external not fetched`;
    });
    check("landing: the privacy toggle switches views", () => {
      ab("find", "role", "button", "click", "--name", "What the agents see");
      const agents = evalJs("[document.querySelector('[data-testid=privacy-card]').dataset.viewer, document.querySelectorAll('[data-testid=privacy-card] dd[data-state=hide]').length]");
      ab("find", "role", "button", "click", "--name", "What a competitor sees");
      const comp = evalJs("[document.querySelector('[data-testid=privacy-card]').dataset.viewer, document.querySelectorAll('[data-testid=privacy-card] dd[data-state=hide]').length]");
      assert(agents[0] === "agents" && comp[0] === "competitor", `viewer ${agents[0]} -> ${comp[0]}`);
      assert(agents[1] === 0 && comp[1] > 0, `hidden fields: agents ${agents[1]}, competitor ${comp[1]}`);
      return `competitor hides ${comp[1]} fields`;
    });
    check("landing: reduced motion renders with no running animation", () => {
      ab("set", "media", "reduced-motion");
      clearLogs();
      ab("reload");
      ab("wait", "--load", "networkidle");
      ab("wait", "2000");
      const errs = ab("errors").errors;
      assert(errs.length === 0, `page errors with reduced motion (hydration?): ${JSON.stringify(errs).slice(0, 200)}`);
      const running = evalJs("document.getAnimations().filter(a => a.playState === 'running' && (a.effect?.getTiming().duration ?? 0) > 1).length");
      const demoLines = evalJs("document.querySelectorAll('[data-testid=hero-demo] li').length");
      assert(running === 0, `${running} animations running`);
      assert(demoLines === 4, `hero demo shows ${demoLines} of 4 lines`);
      return "hero demo shows the whole exchange";
    });
    ab("set", "media", "no-preference");

    // ---- explorer
    pageChecks(base, "/explorer", "explorer");
    check("explorer: six stat tiles", () => {
      const n = evalJs("document.querySelectorAll('[data-testid=tiles] > li').length");
      assert(n === 6, `${n} tiles`);
    });
    check("explorer: shielded rows hide amount and payee, public rows show an amount", () => {
      const r = evalJs(`({
        shieldedRows: document.querySelectorAll('[data-testid=shielded-table] tbody tr').length,
        shieldedHidden: document.querySelectorAll('[data-testid=shielded-table] tbody [aria-label=Hidden]').length,
        shieldedUsdc: /USDC/.test(document.querySelector('[data-testid=shielded-table]')?.textContent ?? ''),
        publicRows: document.querySelectorAll('[data-testid=public-table] tbody tr').length,
        publicUsdc: /\\d\\.\\d{2} USDC/.test(document.querySelector('[data-testid=public-table]')?.textContent ?? ''),
        error: !!document.querySelector('[data-testid=chain-error]'),
      })`);
      assert(!r.error, "the page shows 'chain unreachable'");
      assert(r.shieldedRows > 0, "no shielded deals listed");
      assert(r.shieldedHidden === r.shieldedRows * 2, `${r.shieldedHidden} hidden cells for ${r.shieldedRows} rows`);
      assert(!r.shieldedUsdc, "a shielded row shows an amount");
      assert(r.publicRows === 0 || r.publicUsdc, "public rows show no amount");
      return `${r.shieldedRows} shielded, ${r.publicRows} public`;
    });
    if (fixture) {
      check("explorer: fixture mode is labelled on screen", () => {
        assert(evalJs("!!document.querySelector('[data-testid=fixture-notice]')"), "no fixture notice");
      });
    }
    check("explorer: API returns JSON for the default network", () => {
      const body = JSON.parse(execFileSync("curl", ["-s", "-m", "120", new URL("/api/pool-activity", base).href], { encoding: "utf8" }));
      assert(body.summary && typeof body.summary.counts.notes === "number", JSON.stringify(body).slice(0, 200));
      return `${body.network}, ${body.summary.counts.notes} notes`;
    });
  } finally {
    try {
      ab("close");
    } catch {}
    server?.kill();
  }

  const failed = results.filter((r) => !r.ok);
  console.log(`\n${results.length - failed.length}/${results.length} checks passed${shots ? `; screenshots in ${shotsDir}` : ""}`);
  process.exit(failed.length ? 1 : 0);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
