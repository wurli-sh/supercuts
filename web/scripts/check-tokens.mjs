// Token parity (D-35): every colour and shadow token in wotta's `@theme` must exist in web/app/globals.css with the
// same value. Supercuts may add tokens (night-*, radii) but may not drop or change one of wotta's. Exit 1 on any
// difference. wotta is a local reference checkout; pass --wotta <path to its globals.css> to point elsewhere.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf("--wotta");
const wottaPath = resolve(i > 0 ? process.argv[i + 1] : "/home/probin-sir/Documents/hackathons/wotta/apps/web/src/app/globals.css");
const oursPath = resolve(here, "../app/globals.css");

if (!existsSync(wottaPath)) {
  console.error(`check-tokens: wotta globals.css not found at ${wottaPath} (pass --wotta <path>)`);
  process.exit(1);
}

/** Custom properties declared in the file's first `@theme { ... }` block (nested blocks such as @keyframes skipped). */
function themeTokens(css) {
  const src = css.replace(/\/\*[\s\S]*?\*\//g, "");
  const start = src.indexOf("@theme");
  if (start < 0) throw new Error("no @theme block");
  let depth = 0;
  let body = "";
  for (let p = src.indexOf("{", start); p < src.length; p++) {
    const ch = src[p];
    if (ch === "{") depth++;
    if (ch === "}") depth--;
    if (depth === 1 && ch !== "{") body += ch;
    if (depth === 0) break;
  }
  const out = new Map();
  for (const m of body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)) out.set(m[1], m[2].trim().replace(/\s+/g, " ").toLowerCase());
  return out;
}

const wotta = themeTokens(readFileSync(wottaPath, "utf8"));
const ours = themeTokens(readFileSync(oursPath, "utf8"));
const checked = [...wotta.keys()].filter((k) => k.startsWith("--color-") || k.startsWith("--shadow-"));
const problems = [];
for (const k of checked) {
  if (!ours.has(k)) problems.push(`missing  ${k} (wotta: ${wotta.get(k)})`);
  else if (ours.get(k) !== wotta.get(k)) problems.push(`differs  ${k}: wotta ${wotta.get(k)}, ours ${ours.get(k)}`);
}

if (problems.length) {
  console.error(`check-tokens: ${problems.length} difference(s) from wotta\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`check-tokens: ${checked.length} colour and shadow tokens match wotta`);
