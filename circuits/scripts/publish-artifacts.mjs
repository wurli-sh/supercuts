// D-29: publish wasm + zkey + vkey of the 3 circuits (and manifest.json) as assets of the GitHub Release
// `circuits-v<verifierVersion>`, then re-download every asset and compare SHA-256. Records asset URLs in
// config/artifacts.json. Outward-facing: only run when the owner has approved (config/approvals.json
// `publishProvingKeyRelease`, or an explicit owner instruction).
import { execFileSync } from "node:child_process";
import { copyFileSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { CIRCUITS, buildDir, paths, readArtifacts, sha256, writeArtifacts } from "./lib.mjs";

const VERIFIER_VERSION = 1;
const tag = `circuits-v${VERIFIER_VERSION}`;
const gh = (args, opts = {}) => execFileSync("gh", args, { encoding: "utf8", ...opts });
const repo = JSON.parse(gh(["repo", "view", "--json", "nameWithOwner,isPrivate"]));
const artifacts = readArtifacts();

const stage = resolve(buildDir, "release");
rmSync(stage, { recursive: true, force: true });
mkdirSync(stage, { recursive: true });
const files = [];
for (const name of CIRCUITS) {
  const p = paths(name);
  const pin = artifacts.circuits[name];
  for (const [kind, src, pinned] of [["wasm", p.wasm, pin.wasmSha256], ["zkey", p.zkey, pin.zkeySha256], ["vkey", p.vkey, pin.vkeySha256]]) {
    const out = `${name}.${kind === "vkey" ? "vkey.json" : kind}`;
    const hash = sha256(readFileSync(src));
    if (hash !== pinned) throw new Error(`${out}: local hash ${hash} != pinned ${pinned}; refusing to publish`);
    copyFileSync(src, resolve(stage, out));
    files.push({ name: out, circuit: name, kind, size: statSync(src).size, sha256: hash });
  }
}
const manifest = { verifierVersion: VERIFIER_VERSION, tag, createdAt: new Date().toISOString(), files };
writeFileSync(resolve(stage, "manifest.json"), JSON.stringify(manifest, null, 2) + "\n");

let exists = true;
try { gh(["release", "view", tag], { stdio: "pipe" }); } catch { exists = false; }
if (!exists) {
  gh(["release", "create", tag, "--title", `Circuit artifacts v${VERIFIER_VERSION}`, "--notes",
    `Proving artifacts (wasm, zkey, vkey) for deposit/transfer/withdraw, verifierVersion ${VERIFIER_VERSION}. Hackathon trusted setup; see docs/security.md. Verify every file against manifest.json / config/artifacts.json.`]);
}
const upload = [...files.map((f) => resolve(stage, f.name)), resolve(stage, "manifest.json")];
gh(["release", "upload", tag, "--clobber", ...upload]);

// verify by re-downloading
const dl = resolve(buildDir, "release-verify");
rmSync(dl, { recursive: true, force: true });
mkdirSync(dl, { recursive: true });
gh(["release", "download", tag, "--dir", dl, "--clobber"]);
for (const f of files) {
  const got = sha256(readFileSync(resolve(dl, f.name)));
  if (got !== f.sha256) throw new Error(`${f.name}: downloaded hash ${got} != ${f.sha256}`);
}
const manifestSha = sha256(readFileSync(resolve(dl, "manifest.json")));

const base = `https://github.com/${repo.nameWithOwner}/releases/download/${tag}`;
artifacts.release = { tag, repo: repo.nameWithOwner, private: repo.isPrivate, manifestSha256: manifestSha, assets: Object.fromEntries(files.map((f) => [f.name, { url: `${base}/${f.name}`, size: f.size, sha256: f.sha256 }])) };
writeArtifacts(artifacts);
console.log(JSON.stringify({ ok: true, tag, repo: repo.nameWithOwner, private: repo.isPrivate, assets: files.length + 1, verified: files.length }));
