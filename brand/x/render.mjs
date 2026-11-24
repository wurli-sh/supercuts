#!/usr/bin/env node
// Renders the X assets in brand/x/templates to brand/x/out at exact pixel sizes with agent-browser (D-33).
//
//   node brand/x/render.mjs                    uses the live explorer API at https://supercuts-seoul-web.vercel.app
//   node brand/x/render.mjs --api <base url>   another deployment or a local server (e.g. http://localhost:3300)
//
// The bar art in brand/x/art is a native toolcraft polar-signals export (see README.md); this script only lays text over
// it. post-explorer is filled from the live API at render time, and the block and time it read are printed in the image.
import { execFileSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const api = argv.includes("--api") ? argv[argv.indexOf("--api") + 1] : "https://supercuts-seoul-web.vercel.app";
const templates = resolve(here, "templates");
const out = resolve(here, "out");
const session = ["--session", `sc-x-${process.pid}`];

const ASSETS = [
  { template: "header.html", file: "header-1500x500.png", w: 1500, h: 500 },
  { template: "post-launch.html", file: "post-launch-1600x900.png", w: 1600, h: 900 },
  { template: "post-shielded-vs-public.html", file: "post-shielded-vs-public-1600x900.png", w: 1600, h: 900 },
  { template: "post-explorer.html", file: "post-explorer-1600x900.png", w: 1600, h: 900, live: true },
];

const ab = (...a) => execFileSync("agent-browser", [...session, ...a], { encoding: "utf8", timeout: 120_000 });

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const short = (v) => (v.length > 12 ? `${v.slice(0, 6)}…${v.slice(-4)}` : v);
const hex = (v) => short(`0x${BigInt(v).toString(16).padStart(64, "0")}`);
const usdc = (v) => `${(Number(BigInt(v)) / 1e6).toFixed(2)} USDC`;
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]);

/** Fills post-explorer from the API; throws rather than render made-up numbers. */
async function explorerVars() {
  const r = await fetch(new URL("/api/pool-activity?net=hsp-testnet", api), { signal: AbortSignal.timeout(120_000) });
  const d = await r.json();
  if (!r.ok || !d.summary) throw new Error(`explorer API ${r.status}: ${JSON.stringify(d).slice(0, 200)}`);
  const s = d.summary;
  const pick = (k) => s.feed.find((e) => e.kind === k);
  const rows = [];
  const deal = pick("dealTransferred");
  if (deal) rows.push(`<div class="r"><span class="b">${deal.block}</span><span>Shielded deal</span><span class="w">${esc(hex(deal.dealCommitment))} <span>amount <span class="redaction"></span></span> <span>payee <span class="redaction"></span></span></span></div>`);
  const pub = pick("publicSettlement");
  if (pub) rows.push(`<div class="r"><span class="b">${pub.block}</span><span>Public settlement</span><span class="w">${esc(short(pub.from))} → ${esc(short(pub.to))} <b>${usdc(pub.amount)}</b></span></div>`);
  const dep = pick("depositClaimed");
  if (dep) rows.push(`<div class="r"><span class="b">${dep.block}</span><span>Deposit</span><span class="w">${usdc(dep.amount)} into the pool</span></div>`);
  return {
    NETWORK: "HashKey Chain testnet",
    NOTES: plural(s.counts.notes, "note hides", "notes hide"),
    DEALS: plural(s.counts.deals, "shielded deal", "shielded deals"),
    PUBLIC: `${plural(s.counts.publicSettlements, "settlement is", "settlements are")} public.`,
    ROWS: rows.join(""),
    HEAD: d.head,
    TIME: `${d.fetchedAt.slice(0, 16).replace("T", " ")} UTC`,
  };
}

async function main() {
  mkdirSync(out, { recursive: true });
  const live = await explorerVars();
  const record = { renderedAt: new Date().toISOString(), api, explorer: live, assets: [] };
  try {
    for (const a of ASSETS) {
      let page = resolve(templates, a.template);
      if (a.live) {
        let html = readFileSync(page, "utf8");
        for (const [k, v] of Object.entries(live)) html = html.replaceAll(`{{${k}}}`, k === "ROWS" ? v : esc(v));
        if (/\{\{\w+\}\}/.test(html)) throw new Error(`${a.template}: unfilled placeholder`);
        page = resolve(templates, `.${a.template}`);
        writeFileSync(page, html);
      }
      ab("set", "viewport", String(a.w), String(a.h));
      ab("open", pathToFileURL(page).href);
      ab("wait", "--fn", "document.fonts.status === 'loaded' && [...document.images].every(i => i.complete)");
      ab("wait", "400");
      const fonts = JSON.parse(ab("--json", "eval", "[...document.fonts].filter(f => f.status === 'loaded').map(f => f.family)")).data.result;
      if (!fonts.some((f) => /Onest/.test(f))) throw new Error(`${a.template}: Onest did not load`);
      ab("screenshot", resolve(out, a.file));
      if (a.live) rmSync(page);
      record.assets.push({ file: a.file, size: `${a.w}x${a.h}`, template: a.template, fonts: [...new Set(fonts)] });
      console.log(`rendered ${a.file}`);
    }
  } finally {
    try {
      ab("close");
    } catch {}
  }
  writeFileSync(resolve(out, "render-record.json"), `${JSON.stringify(record, null, 2)}\n`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
