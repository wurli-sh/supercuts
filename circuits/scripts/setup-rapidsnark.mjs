// Opt-in RapidSnark install (D-9). iden3 publishes prebuilt v0.0.4 binaries for linux-x86_64 and
// macOS-arm64 (checked 2026-11-23, GitHub releases API) but NO checksum. So this script refuses to
// install unless the zip's SHA-256 is already pinned in config/artifacts.json, or the owner passes
// --pin-first-download to pin what they fetched. An unpinned binary is never used.
// RAPIDSNARK_PATH may point at a pre-installed binary; its hash is checked against the pin too.
import { execFileSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { arch, platform } from "node:os";
import { resolve } from "node:path";
import { buildDir, readArtifacts, sha256, writeArtifacts } from "./lib.mjs";

const TAG = "v0.0.4";
const ASSETS = { "linux-x64": "rapidsnark-linux-x86_64", "darwin-arm64": "rapidsnark-macOS-arm64" };
const key = `${platform()}-${arch()}`;
const dir = resolve(buildDir, "rapidsnark");
export const rapidsnarkBin = process.env.RAPIDSNARK_PATH ?? resolve(dir, `${ASSETS[key]}-${TAG}/bin/prover`);

export function rapidsnarkAvailable() {
  const art = readArtifacts().rapidsnark?.platforms?.[key];
  return Boolean(art?.binarySha256 && existsSync(rapidsnarkBin) && sha256(readFileSync(rapidsnarkBin)) === art.binarySha256);
}

export async function installRapidsnark({ pinFirst = false } = {}) {
  const asset = ASSETS[key];
  if (!asset) throw new Error(`no prebuilt rapidsnark ${TAG} for ${key}`);
  const url = `https://github.com/iden3/rapidsnark/releases/download/${TAG}/${asset}-${TAG}.zip`;
  const artifacts = readArtifacts();
  const pinned = artifacts.rapidsnark?.platforms?.[key];
  if (!pinned && !pinFirst) throw new Error("no pinned rapidsnark hash; pass --pin-first-download to pin the first fetch (owner decision)");
  mkdirSync(dir, { recursive: true });
  const zip = Buffer.from(await (await fetch(url)).arrayBuffer());
  const zipSha = sha256(zip);
  if (pinned && pinned.zipSha256 !== zipSha) throw new Error(`rapidsnark zip hash mismatch: ${zipSha}`);
  const zipPath = resolve(dir, `${asset}.zip`);
  writeFileSync(zipPath, zip);
  execFileSync("unzip", ["-o", "-q", zipPath, "-d", dir]);
  const bin = resolve(dir, `${ASSETS[key]}-${TAG}/bin/prover`);
  chmodSync(bin, 0o755);
  artifacts.rapidsnark = {
    tag: TAG, commit: "74dd3911e48f1a18605977bf2a12adb38222fd9c", source: "iden3/rapidsnark GitHub release (prebuilt)",
    platforms: { ...(artifacts.rapidsnark?.platforms ?? {}), [key]: { url, zipSha256: zipSha, binarySha256: sha256(readFileSync(bin)) } },
  };
  writeArtifacts(artifacts);
  console.log(`rapidsnark ${TAG} installed for ${key}`);
}

if (import.meta.url === `file://${process.argv[1]}`) await installRapidsnark({ pinFirst: process.argv.includes("--pin-first-download") });
