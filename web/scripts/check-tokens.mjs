// Token parity (plan P3.3): every custom property in roof's tokens.css must exist in web/app/tokens.css with the same
// value, per selector block, after renaming --rq- to --sc-. Nothing may be added or dropped. Exit 1 on any difference.
// roof/ is a local, git-ignored reference folder; pass --roof <path> to point elsewhere.
import { existsSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const i = process.argv.indexOf("--roof");
const roofPath = resolve(i > 0 ? process.argv[i + 1] : resolve(here, "../../roof/packages/ui/src/tokens.css"));
const oursPath = resolve(here, "../app/tokens.css");

if (!existsSync(roofPath)) {
  console.error(`check-tokens: roof tokens not found at ${roofPath} (roof/ is a local reference folder; pass --roof <path>)`);
  process.exit(1);
}

/** Map of "selector :: --name" -> normalized value, for every custom property declared in a rule block. */
function tokens(css, from, to) {
  const out = new Map();
  const noComments = css.replace(/\/\*[\s\S]*?\*\//g, "");
  for (const m of noComments.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selector = m[1].trim().replace(/\s+/g, " ");
    for (const d of m[2].matchAll(/(--[\w-]+)\s*:\s*([^;]+);?/g)) {
      const name = from ? d[1].replace(from, to) : d[1];
      out.set(`${selector} :: ${name}`, d[2].trim().replace(/\s+/g, " ").toLowerCase());
    }
  }
  return out;
}

const roof = tokens(readFileSync(roofPath, "utf8"), /^--rq-/, "--sc-");
const ours = tokens(readFileSync(oursPath, "utf8"));
const problems = [];
for (const [k, v] of roof) {
  if (!ours.has(k)) problems.push(`missing  ${k} (roof: ${v})`);
  else if (ours.get(k) !== v) problems.push(`differs  ${k}: roof ${v}, ours ${ours.get(k)}`);
}
for (const k of ours.keys()) if (!roof.has(k)) problems.push(`extra    ${k}`);

if (problems.length) {
  console.error(`check-tokens: ${problems.length} difference(s)\n  ${problems.join("\n  ")}`);
  process.exit(1);
}
console.log(`check-tokens: ${roof.size} tokens match roof (--rq- -> --sc-)`);
