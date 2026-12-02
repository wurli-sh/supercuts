#!/usr/bin/env node
// Landing and explorer e2e, driven by agent-browser (D-33). Plan P3.3 + P3.4; layout checks follow D-37.
//
//   pnpm --filter @supercuts-seoul/web e2e                 starts `next start` on :3311 with SC_EXPLORER_FIXTURE=1 (needs a build)
//   pnpm --filter @supercuts-seoul/web e2e --url <base>    checks a running site (local or the Vercel URL); live chain data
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

const LANDING_HEADINGS = [
  "Private deals between agents",
  "Every deal, end to end private.",
  "What the chain sees",
  "Check it yourself. Every address, on chain.",
  "Privacy without proof is just a promise.",
];

/** Document height, rounded: interaction may swap content but must not grow the page. */
const DOC_HEIGHT = "Math.round(document.documentElement.scrollHeight)";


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

function assertPng(url, width, height) {
  const png = execFileSync("curl", ["-fsS", "-m", "15", url.href]);
  assert(png.subarray(0, 8).toString("hex") === "89504e470d0a1a0a", `${url.pathname} is not a PNG`);
  assert(png.readUInt32BE(16) === width && png.readUInt32BE(20) === height, `${url.pathname} is not ${width}×${height}`);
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
      // Scroll through once so scroll-triggered reveals have played before the full-page capture.
      evalJs("new Promise(async r => { for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise(t => setTimeout(t, 120)); } scrollTo(0, 0); r(true); })");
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
    check("landing: the install manifest links to the app icons", () => {
      const url = new URL(evalJs("document.querySelector('link[rel=manifest]').getAttribute('href')"), base);
      const manifest = JSON.parse(execFileSync("curl", ["-fsS", "-m", "15", url.href], { encoding: "utf8" }));
      assert(manifest.id === "/" && manifest.start_url === "/" && manifest.scope === "/", "manifest should launch at the site root");
      assert(manifest.display === "standalone", "manifest should launch as a standalone app");
      for (const size of [192, 512]) {
        const icon = manifest.icons.find((icon) => icon.sizes === `${size}x${size}` && icon.type === "image/png" && (icon.purpose ?? "any") === "any");
        assert(icon, `missing ${size}px app icon`);
        assertPng(new URL(icon.src, url), size, size);
      }
      assert(manifest.icons.some((icon) => icon.sizes === "512x512" && icon.purpose === "maskable"), "missing 512px maskable app icon");
    });
    check("landing: Open Graph and X link to the same share banner", () => {
      const meta = evalJs(`({
        og: document.querySelector('meta[property="og:image"]')?.content,
        alt: document.querySelector('meta[property="og:image:alt"]')?.content,
        twitter: document.querySelector('meta[name="twitter:image"]')?.content,
        card: document.querySelector('meta[name="twitter:card"]')?.content,
      })`);
      assert(meta.og && meta.og === meta.twitter && meta.card === "summary_large_image", "missing or mismatched share banner metadata");
      assert(meta.alt?.includes("end-to-end encrypted"), "missing share banner description");
      const { pathname, search } = new URL(meta.og);
      assertPng(new URL(pathname + search, base), 1200, 630);
    });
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
    check("landing: the desktop rail shows GitHub and X and the mobile menu and footer show all contact links", () => {
      const expected = [
        { href: "https://github.com/wurli-sh/supercuts-seoul", target: "_blank" },
        { href: "https://www.youtube.com/@supercutslab", target: "_blank" },
        { href: "https://x.com/supercutslab", target: "_blank" },
        { href: "mailto:supercuts.seoul@gmail.com", target: "" },
      ];
      function checkLinks(selector, expectedLinks) {
        const links = evalJs(`(() => {
          const region = document.querySelector(${JSON.stringify(selector)});
          const github = [...region.querySelectorAll("a")].find(a => a.textContent.trim() === "GitHub");
          return [...github.closest("ul").querySelectorAll("a")]
            .map(a => ({ href: a.href, target: a.target }));
        })()`);
        assert(JSON.stringify(links) === JSON.stringify(expectedLinks), `wrong contact links in ${selector}`);
      }
      checkLinks('[data-testid="rail-nav"]', [expected[0], expected[2]]);
      checkLinks("footer", [...expected, { href: "https://github.com/wurli-sh/supercuts-seoul/blob/main/LICENSE", target: "_blank" }]);
      ab("set", "viewport", "390", "900");
      try {
        ab("find", "role", "button", "click", "--name", "Menu");
        checkLinks("#mobile-nav", expected);
        ab("press", "Escape");
      } finally {
        ab("set", "viewport", "1440", "900");
      }
    });
    check("landing: mobile menu Escape restores focus to its trigger", () => {
      ab("set", "viewport", "390", "900");
      try {
        ab("find", "role", "button", "click", "--name", "Menu");
        ab("press", "Tab");
        assert(evalJs("document.activeElement.closest('#mobile-nav') !== null"), "Tab should enter the menu");
        ab("press", "Escape");
        assert(evalJs("document.getElementById('mobile-nav').hidden && document.activeElement.dataset.testid === 'menu-button'"), "Escape should close the menu and restore focus");
      } finally {
        ab("set", "viewport", "1440", "900");
      }
    });
    check("landing: the privacy toggle switches views", () => {
      ab("find", "role", "button", "click", "--name", "The agents");
      const agents = evalJs("[document.querySelector('[data-testid=privacy-card]').dataset.viewer, document.querySelectorAll('[data-testid=privacy-card] dd[data-state=hide]').length]");
      ab("find", "role", "button", "click", "--name", "A competitor");
      const comp = evalJs("[document.querySelector('[data-testid=privacy-card]').dataset.viewer, document.querySelectorAll('[data-testid=privacy-card] dd[data-state=hide]').length]");
      assert(agents[0] === "agents" && comp[0] === "competitor", `viewer ${agents[0]} -> ${comp[0]}`);
      assert(agents[1] === 0 && comp[1] > 0, `hidden fields: agents ${agents[1]}, competitor ${comp[1]}`);
      return `competitor hides ${comp[1]} fields`;
    });
    check("landing: fonts are Space Grotesk and Geist Mono, never Onest", () => {
      const f = evalJs("({ h1: getComputedStyle(document.querySelector('h1')).fontFamily, code: getComputedStyle(document.querySelector('code')).fontFamily, onest: [...document.querySelectorAll('*')].some(e => /onest/i.test(getComputedStyle(e).fontFamily)), loaded: [...document.fonts].filter(x => x.status === 'loaded').map(x => x.family) })");
      assert(/space.?grotesk/i.test(f.h1), `h1 font: ${f.h1}`);
      assert(/geist.?mono/i.test(f.code), `code font: ${f.code}`);
      assert(!f.onest, "an element still uses Onest");
      return f.loaded.join(", ");
    });
    check("landing: rail nav on wide screens, menu button on phones", () => {
      const wide = evalJs("[getComputedStyle(document.querySelector('[data-testid=rail-nav]')).display, getComputedStyle(document.querySelector('[data-testid=menu-button]')).display]");
      ab("set", "viewport", "375", "800");
      const narrow = evalJs("[getComputedStyle(document.querySelector('[data-testid=rail-nav]')).display, getComputedStyle(document.querySelector('[data-testid=menu-button]')).display]");
      ab("set", "viewport", "1440", "900");
      assert(wide[0] !== "none" && narrow[0] === "none", `rail display ${wide[0]} / ${narrow[0]}`);
      assert(narrow[1] !== "none", "menu button hidden on a phone");
    });
    check("landing: interaction never grows the page", () => {
      const before = evalJs(DOC_HEIGHT);
      const n = evalJs("document.querySelectorAll('main section button').length");
      for (let i = 0; i < n; i++) evalJs(`document.querySelectorAll('main section button')[${i}].click()`);
      ab("wait", "800");
      const after = evalJs(DOC_HEIGHT);
      assert(Math.abs(after - before) <= 2, `height ${before} -> ${after}`);
      return `${n} controls clicked`;
    });
    check("landing: no layout shift and no long tasks while the hero animates", () => {
      ab("reload");
      ab("wait", "--load", "networkidle");
      const long = evalJs("new Promise(r => { const n = []; new PerformanceObserver(l => n.push(...l.getEntries().map(e => Math.round(e.duration)))).observe({ type: 'longtask', buffered: true }); setTimeout(() => r(n), 4500); })");
      const cls = ab("vitals").cls.score;
      assert(cls < 0.01, `CLS ${cls}`);
      assert(long.length === 0, `long tasks: ${long.join(", ")} ms`);
      return `CLS ${cls}`;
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
      const r = evalJs("({ flags: [...document.querySelectorAll('[data-static]')].map(e => e.dataset.static), live: [...document.querySelectorAll('svg')].filter(s => s.querySelector('animate,animateTransform,animateMotion') && !s.animationsPaused()).length })");
      assert(running === 0, `${running} animations running`);
      assert(r.flags.length >= 1 && r.flags.every((f) => f === "true"), `static flags ${r.flags.join(",")}`);
      assert(r.live === 0, `${r.live} SVG scenes still animating`);
      return `${r.flags.length} animated scenes frozen on one frame`;
    });
    ab("set", "media", "no-preference");

    // ---- explorer
    if (fixture) {
      check("explorer: first navigation and network switches work while activity requests are pending", () => {
        open(new URL("/", base).href);
        evalJs(`(async () => {
          const fetchActual = window.fetch;
          const data = await (await fetchActual("/api/pool-activity")).json();
          const requests = window.activityRequests = {};
          window.fetch = (url, ...args) => {
            if (!String(url).startsWith("/api/pool-activity?")) return fetchActual(url, ...args);
            return new Promise(resolve => {
              requests[url] = (head, age = 0) => {
                const network = new URL(url, location.origin).searchParams.get("net");
                resolve(Response.json({ ...data, network, head, fetchedAt: new Date(Date.now() - age).toISOString() }));
              };
            });
          };
        })()`);
        const mainnet = "/api/pool-activity?net=hsk-mainnet";
        const testnet = "/api/pool-activity?net=hsp-testnet";
        const headIs = (head) => `document.querySelector('[data-testid=ledger-head]')?.textContent.startsWith('Head ${head} ·')`;
        ab("find", "testid", "hero-explorer", "click");
        ab("wait", "--fn", `!!window.activityRequests["${mainnet}"] && !!window.activityRequests["${testnet}"]`);
        assert(evalJs("document.getElementById('explorer-network-mainnet').getAttribute('aria-pressed') === 'true'"), "network tabs missing during first load");
        assert(!evalJs("!!document.querySelector('[data-testid=ledger]')"), "mainnet activity resolved before release");
        evalJs(`window.activityRequests["${testnet}"]("212", 60_000)`);
        ab("wait", "--fn", `!!window.activityRequests["${testnet}&fresh=1"]`);
        ab("find", "role", "button", "click", "--name", "Testnet · chain 133");
        ab("wait", "--fn", `location.search.includes('network=testnet') && ${headIs(212)}`);
        evalJs(`window.activityRequests["${mainnet}"]("140")`);
        ab("back");
        ab("wait", "--fn", `!location.search && ${headIs(140)}`);
        ab("forward");
        ab("wait", "--fn", `location.search.includes('network=testnet') && ${headIs(212)}`);
        evalJs(`window.activityRequests["${testnet}&fresh=1"]("213")`);
        ab("wait", "--fn", headIs(213));
      });
    }
    pageChecks(base, "/explorer", "explorer");
    ab("wait", "[data-testid=ledger]");
    check("explorer: the totals read as one sentence", () => {
      const t = evalJs("document.querySelector('[data-testid=explorer-sentence]')?.textContent ?? ''");
      assert(/^[A-Z][a-z-]*( [a-z-]+)* notes? hides? [a-z][a-z-]*( [a-z-]+)* shielded deals?\./.test(t.replace(/\s+/g, " ").trim()), `sentence: ${t}`);
      return t;
    });
    check("explorer: shielded rows hide amount and payee, public rows show an amount", () => {
      const r = evalJs(`({
        shieldedRows: document.querySelectorAll('[data-testid=ledger] [data-kind=dealTransferred]').length,
        shieldedHidden: document.querySelectorAll('[data-testid=ledger] [data-kind=dealTransferred] [aria-label=Hidden]').length,
        shieldedUsdc: [...document.querySelectorAll('[data-testid=ledger] [data-kind=dealTransferred]')].some(r => /USDC/.test(r.textContent) || r.querySelector('img[alt=USDC]')),
        publicRows: document.querySelectorAll('[data-testid=ledger] [data-kind=publicSettlement]').length,
        publicUsdc: [...document.querySelectorAll('[data-testid=ledger] [data-kind=publicSettlement]')].every(r => /\\d\\.\\d{2}/.test(r.textContent) && (/USDC/.test(r.textContent) || r.querySelector('img[alt=USDC]'))),
        error: !!document.querySelector('[data-testid=chain-error]'),
      })`);
      assert(!r.error, "the page shows 'chain unreachable'");
      assert(r.shieldedRows > 0, "no shielded deals listed");
      assert(r.shieldedHidden === r.shieldedRows * 2, `${r.shieldedHidden} hidden cells for ${r.shieldedRows} rows`);
      assert(!r.shieldedUsdc, "a shielded row shows an amount");
      assert(r.publicRows === 0 || r.publicUsdc, "public rows show no amount");
      return `${r.shieldedRows} shielded, ${r.publicRows} public`;
    });
    check("explorer: filters narrow the ledger and selecting a row explains it", () => {
      ab("find", "role", "button", "click", "--name", "Shielded");
      const kinds = evalJs("[...new Set([...document.querySelectorAll('[data-testid=ledger] [data-kind]')].map(r => r.dataset.kind))]");
      assert(kinds.every((k) => k === "dealTransferred" || k === "noteInserted"), `kinds after filter: ${kinds.join(", ")}`);
      evalJs("document.querySelector('[data-testid=ledger] [data-kind=dealTransferred] button')?.click()");
      ab("wait", "500");
      const detail = evalJs("document.querySelector('[data-testid=row-detail]')?.textContent ?? ''");
      assert(/Shielded deal/.test(detail) && /competitor learns/.test(detail), detail.slice(0, 120));
      ab("find", "role", "button", "click", "--name", "All");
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

    check("explorer: refresh fetches activity without resetting the filter", () => {
      ab("find", "role", "button", "click", "--name", "Shielded");
      ab("find", "role", "button", "click", "--name", "Refresh activity");
      ab("wait", "--fn", "!document.querySelector('[aria-label=\"Refresh activity\"]').disabled");
      const r = evalJs(`({
        status: document.querySelector('[role=status]').textContent,
        filtered: document.getElementById('ledger-filter-shielded').getAttribute('aria-pressed'),
        rows: document.querySelectorAll('[data-testid=ledger] li').length,
      })`);
      assert(/Activity (refreshed|is up to date)/.test(r.status), r.status);
      assert(r.filtered === "true" && r.rows > 0, JSON.stringify(r));
    });
    check("explorer: refresh keeps rows while pending and on failure, then recovers", () => {
      const before = evalJs("document.querySelector('[data-testid=ledger]').textContent");
      evalJs(`(() => {
        window.savedFetch = window.fetch;
        window.refreshRequests = 0;
        window.fetch = () => {
          window.refreshRequests++;
          return new Promise(resolve => { window.finishRefresh = () => resolve(new Response('{}', { status: 502 })); });
        };
      })()`);
      try {
        ab("find", "role", "button", "click", "--name", "Refresh activity");
        const pending = evalJs(`(() => {
          const button = document.querySelector('[aria-label="Refresh activity"]');
          button.click();
          return { disabled: button.disabled, requests: window.refreshRequests,
            rows: document.querySelector('[data-testid=ledger]').textContent };
        })()`);
        assert(pending.disabled && pending.requests === 1, JSON.stringify(pending));
        assert(pending.rows === before, "rows changed during refresh");
        evalJs("window.finishRefresh()");
        ab("wait", "--text", "Refresh failed. Try again.");
        assert(evalJs("document.querySelector('[data-testid=ledger]').textContent") === before, "failure cleared rows");
      } finally {
        evalJs("window.fetch = window.savedFetch");
      }
      ab("find", "role", "button", "click", "--name", "Refresh activity");
      ab("wait", "--fn", "!document.querySelector('[aria-label=\"Refresh activity\"]').disabled");
      assert(!evalJs("document.querySelector('[role=status]').textContent.includes('failed')"), "retry failed");
      ab("find", "role", "button", "click", "--name", "All");
    });

    check("explorer: the network switcher moves between mainnet and testnet", () => {
      // mainnet is the default view once deployed, so go to testnet first and back
      ab("find", "role", "button", "click", "--name", "Testnet · chain 133");
      ab("wait", "--fn", "location.search.includes('network=testnet') && document.getElementById('explorer-network-testnet')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('[data-testid=ledger]')");
      ab("find", "role", "button", "click", "--name", "Mainnet · chain 177");
      ab("wait", "--fn", "location.search.includes('network=mainnet') && document.getElementById('explorer-network-mainnet')?.getAttribute('aria-pressed') === 'true' && !!document.querySelector('[data-testid=ledger]')");
      return "testnet live, mainnet live";
    });

    if (!fixture) {
      check("explorer: testnet tags HSP-funded payments and the HSP filter shows only them", () => {
        open(new URL("/explorer?network=testnet", base).href);
        ab("wait", "--fn", "!!document.querySelector('[data-testid=ledger] [data-kind]')");
        const line = evalJs("document.querySelector('[data-testid=hsp-line]')?.textContent ?? ''");
        assert(/paid through HSP/.test(line), `no HSP line: ${line}`);
        const tagged = evalJs("document.querySelectorAll('[data-testid=ledger] [data-testid=via-hsp]').length");
        assert(tagged > 0, "no row tagged via HSP");
        ab("find", "role", "button", "click", "--name", "Via HSP");
        const rows = evalJs("[...document.querySelectorAll('[data-testid=ledger] [data-kind]')].map(r => ({ kind: r.dataset.kind, hsp: !!r.querySelector('[data-testid=via-hsp]') }))");
        assert(rows.length === tagged && rows.every((r) => r.hsp && (r.kind === "depositClaimed" || r.kind === "publicSettlement")), JSON.stringify(rows.slice(0, 3)));
        evalJs("document.querySelector('[data-testid=ledger] [data-kind] button')?.click()");
        ab("wait", "500");
        const href = evalJs("document.querySelector('[data-testid=hsp-funding] a')?.href ?? ''");
        assert(/\/tx\/0x[0-9a-f]{64}$/.test(href), `funding link: ${href}`);
        ab("find", "role", "button", "click", "--name", "All");
        return `${tagged} rows via HSP`;
      });
    }

    if (fixture) {
      check("explorer: long activity counts wrap on a phone", () => {
        ab("set", "viewport", "390", "900");
        try {
          open(new URL("/explorer?network=mainnet", base).href);
          ab("wait", "[data-testid=ledger]");
          evalJs(`(async () => {
            const fetchActual = window.fetch;
            const data = await (await fetchActual("/api/pool-activity")).json();
            data.summary.counts.notes = 999999;
            data.summary.counts.deals = 999999;
            window.fetch = (url, ...args) => String(url).startsWith("/api/pool-activity")
              ? Promise.resolve(Response.json(data))
              : fetchActual(url, ...args);
          })()`);
          ab("find", "role", "button", "click", "--name", "Refresh activity");
          ab("wait", "--text", "ninety-nine thousand");
          assert(evalJs("document.documentElement.scrollWidth <= innerWidth"), "long activity counts overflow");
        } finally {
          ab("set", "viewport", "1440", "900");
        }
      });
    }

    // ---- docs and llms.txt
    pageChecks(base, "/docs", "docs");
    check("docs: sections for quickstart, MCP, CLI and SDK, with all three figures", () => {
      const ids = evalJs("['quickstart','mcp','cli','sdk','rules'].filter(id => !document.getElementById(id))");
      assert(ids.length === 0, `missing sections: ${ids.join(", ")}`);
      const figs = evalJs("['docs-stack-tree','docs-deal-timeline','docs-note-split'].filter(t => !document.querySelector(`[data-testid=${t}]`))");
      assert(figs.length === 0, `missing figures: ${figs.join(", ")}`);
    });
    check("docs: every buyer MCP tool is documented", () => {
      const text = evalJs("document.getElementById('mcp').parentElement.textContent");
      const missing = ["get_my_account", "find_agents", "get_passport", "prefund", "open_negotiation", "propose_offer", "counter_offer", "accept_offer", "settle_deal", "deal_status", "approve_payment", "disclose_deal"].filter((t) => !text.includes(t));
      assert(missing.length === 0, `undocumented: ${missing.join(", ")}`);
    });
    check("docs: figures freeze under reduced motion", () => {
      ab("set", "media", "reduced-motion");
      ab("reload");
      ab("wait", "--load", "networkidle");
      const a = evalJs("document.querySelector('[data-testid=docs-deal-timeline]').textContent");
      ab("wait", "1500");
      const b = evalJs("document.querySelector('[data-testid=docs-deal-timeline]').textContent");
      ab("set", "media", "no-preference");
      assert(a === b, "timeline still changes under reduced motion");
    });
    check("i18n: language links preserve the page and selected network", () => {
      ab("open", new URL("/", base).href);
      ab("find", "role", "link", "click", "--name", "한국어");
      ab("wait", "--fn", "location.pathname === '/ko' && document.documentElement.lang === 'ko' && document.querySelector('h1')?.textContent.includes('에이전트')");
      const current = evalJs("document.querySelector('[data-testid=rail-nav] [hreflang=ko]').getAttribute('aria-current')");
      assert(current === "page", "Korean link should be current");
      ab("click", '[data-testid="hero-explorer"]');
      // the URL changes before the server-rendered explorer (a fresh chain read) arrives: wait for its network switch
      ab("wait", "--fn", "location.pathname === '/ko/explorer' && document.documentElement.lang === 'ko' && [...document.querySelectorAll('button')].some((b) => b.textContent.includes('체인 133'))");
      ab("find", "role", "button", "click", "--name", "테스트넷 · 체인 133");
      ab("wait", "--fn", "location.pathname === '/ko/explorer' && location.search.includes('network=testnet')");
      ab("find", "role", "link", "click", "--name", "English");
      ab("wait", "--fn", "location.pathname === '/explorer' && location.search.includes('network=testnet') && document.documentElement.lang === 'en'");
    });
    check("SEO: robots, sitemap and localized metadata agree on canonical URLs", () => {
      const get = (path) => execFileSync("curl", ["-fsS", "-m", "30", "-A", "Googlebot", new URL(path, base).href], { encoding: "utf8" });
      const sitemapUrl = new URL(get("/robots.txt").match(/^Sitemap: (\S+)/m)?.[1]);
      assert(sitemapUrl.pathname === "/sitemap.xml", "robots.txt should link to the sitemap");
      const sitemap = get(sitemapUrl.pathname);
      const canonicals = [...sitemap.matchAll(/<loc>([^<]+)<\/loc>/g)].map(([, url]) => url);
      assert(canonicals.length === 6, `sitemap contains ${canonicals.length} URLs`);
      const titles = new Set();
      for (const [en, ko] of [["/", "/ko"], ["/docs", "/ko/docs"], ["/explorer", "/ko/explorer"]]) {
        for (const [path, lang] of [[en, "en"], [ko, "ko"]]) {
          const canonical = new URL(path, sitemapUrl).href;
          assert(canonicals.includes(canonical), `missing ${path} in sitemap`);
          const html = get(path === "/explorer" ? "/explorer?network=testnet" : path);
          const head = html.split("</head>", 1)[0];
          assert(head.includes(`<html lang="${lang}"`), `wrong HTML language for ${path}`);
          assert(new URL(head.match(/rel="canonical" href="([^"]+)"/)?.[1]).href === canonical, `wrong canonical for ${path}`);
          for (const [code, alternate] of [["en", en], ["ko", ko], ["x-default", en]]) {
            const href = head.match(new RegExp(`hrefLang="${code}" href="([^"]+)"`))?.[1];
            assert(href && new URL(href).href === new URL(alternate, sitemapUrl).href, `missing ${code} alternate on ${path}`);
          }
          const title = head.match(/<title>([^<]+)<\/title>/)?.[1];
          assert(title?.includes("Supercuts") && !titles.has(title), `missing or duplicate title for ${path}`);
          titles.add(title);
          const ogUrl = head.match(/property="og:url" content="([^"]+)"/)?.[1];
          assert(head.includes('name="description"') && ogUrl && new URL(ogUrl).href === canonical, `incomplete metadata for ${path}`);
          if (path === "/") assert(html.includes('"@type":"WebSite"'), "homepage is missing WebSite structured data");
        }
      }
    });
    check("llms.txt: plain text with the MCP, CLI and SDK sections", () => {
      const body = execFileSync("curl", ["-s", "-m", "30", "-D", "-", new URL("/llms.txt", base).href], { encoding: "utf8" });
      assert(/content-type: text\/plain/i.test(body), "not text/plain");
      for (const h of ["# Supercuts", "## MCP server", "## CLI", "## SDK"]) assert(body.includes(h), `missing ${h}`);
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
