// pnpm submission:pack (H-10): writes build/submission/submission.md from config/deployments, config/networks and
// docs/evidence, and prints what is still missing as JSON. Exits non-zero while anything is missing; the file is
// written either way so the draft can be reviewed early.
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { root } from "./lib/ops.ts";
import { buildSubmission, THIRD_PARTY_NOTICES_HEADING } from "./lib/submission.ts";

const json = (p: string) => JSON.parse(readFileSync(p, "utf8"));
const depDir = resolve(root, "config/deployments");
const deployments = Object.fromEntries(readdirSync(depDir).filter((f) => f.endsWith(".json") && f !== "local.json")
  .map((f) => [f.replace(/\.json$/, ""), json(resolve(depDir, f))]));
const evDir = resolve(root, "docs/evidence");
const evidence = readdirSync(evDir).filter((f) => /^(e2e|gate)-.*\.json$/.test(f)).map((file) => ({ file, data: json(resolve(evDir, file)) }));
// demo/README.md is always written; only an actual recording counts.
const demo = existsSync(resolve(root, "demo")) && readdirSync(resolve(root, "demo")).some((f) => /\.(webm|mp4|mov)$/.test(f));
const license = resolve(root, "LICENSE");
const notice = existsSync(license) && readFileSync(license, "utf8").split(/\r?\n/).includes(THIRD_PARTY_NOTICES_HEADING);

const s = buildSubmission({
  networks: json(resolve(root, "config/networks.json")).networks, deployments, evidence,
  files: { readme: existsSync(resolve(root, "README.md")), notice, demo },
});
const out = resolve(root, "build/submission/submission.md");
mkdirSync(resolve(out, ".."), { recursive: true });
writeFileSync(out, s.markdown);
console.log(JSON.stringify({ ok: s.missing.length === 0, file: "build/submission/submission.md", hspRows: s.hspRows.length, gates: s.gates.map((g) => `${g.gate}:${g.pass ? "pass" : "fail"}`), missing: s.missing }, null, 2));
process.exit(s.missing.length === 0 ? 0 : 1);
