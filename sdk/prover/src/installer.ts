// Proving-key installer (D-29): downloads the release assets listed in config/artifacts.json, resumes partial
// downloads with HTTP Range, verifies every SHA-256 (deleting on mismatch) and writes atomically.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { createReadStream, existsSync, mkdirSync, renameSync, rmSync, statSync, createWriteStream } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { pipeline } from "node:stream/promises";
import { Readable } from "node:stream";
import artifactsJson from "../../../config/artifacts.json" with { type: "json" };

export interface AssetPin { url: string; size: number; sha256: string }
export const RELEASE = artifactsJson.release as { tag: string; repo: string; private: boolean; assets: Record<string, AssetPin> };
export const VERIFIER_VERSION = 1;
export const defaultArtifactsDir = (version = VERIFIER_VERSION): string =>
  process.env.SUPERCUTS_ARTIFACTS_DIR ?? join(homedir(), ".supercuts", "artifacts", `v${version}`);

export async function sha256File(path: string): Promise<string> {
  const h = createHash("sha256");
  await pipeline(createReadStream(path), h);
  return h.digest("hex");
}

export interface InstallOptions {
  dir?: string;
  /** Serve assets from here instead of the GitHub release (local fixture server, mirrors). `${baseUrl}/${name}`. */
  baseUrl?: string;
  assets?: Record<string, AssetPin>;
  fetchImpl?: typeof fetch;
  log?: (msg: string) => void;
}
export interface InstallReport { dir: string; downloaded: string[]; cached: string[]; resumed: string[] }

async function download(url: string, part: string, expectedSize: number, f: typeof fetch): Promise<boolean> {
  const have = existsSync(part) ? statSync(part).size : 0;
  if (have >= expectedSize) return false;
  const headers: Record<string, string> = have ? { Range: `bytes=${have}-` } : {};
  const res = await f(url, { headers });
  if (!res.ok || !res.body) {
    const hint = res.status === 404 && RELEASE.private
      ? ` (release ${RELEASE.tag} on ${RELEASE.repo} is not public yet: log in with \`gh auth login\`, or set SUPERCUTS_ARTIFACTS_URL / --base-url to a mirror)`
      : "";
    throw new Error(`download ${url}: HTTP ${res.status}${hint}`);
  }
  const resumed = have > 0 && res.status === 206;
  if (have > 0 && !resumed) rmSync(part); // server ignored Range: start over
  await pipeline(Readable.fromWeb(res.body as never), createWriteStream(part, { flags: resumed ? "a" : "w", mode: 0o644 }));
  return resumed;
}

/** `gh release download` into `part`; false when gh is missing or not authorized, so the caller falls back to HTTPS. */
function ghDownload(name: string, part: string, dir: string): boolean {
  const tmp = `${dir}/.gh-${name}`;
  rmSync(tmp, { recursive: true, force: true });
  try {
    execFileSync("gh", ["release", "download", RELEASE.tag, "-R", RELEASE.repo, "-p", name, "-D", tmp], { stdio: "ignore" });
    rmSync(part, { force: true });
    renameSync(join(tmp, name), part);
    return true;
  } catch {
    return false;
  } finally {
    rmSync(tmp, { recursive: true, force: true });
  }
}

export async function installArtifacts(opts: InstallOptions = {}): Promise<InstallReport> {
  const dir = opts.dir ?? defaultArtifactsDir();
  const assets = opts.assets ?? RELEASE.assets;
  const f = opts.fetchImpl ?? fetch;
  mkdirSync(dir, { recursive: true, mode: 0o700 });
  const report: InstallReport = { dir, downloaded: [], cached: [], resumed: [] };
  for (const [name, pin] of Object.entries(assets)) {
    const final = join(dir, name);
    if (existsSync(final) && (await sha256File(final)) === pin.sha256) { report.cached.push(name); continue; }
    const part = `${final}.part`;
    if (!opts.baseUrl && RELEASE.private && ghDownload(name, part, dir)) {
      // Private release: an authenticated `gh` fetches it (docs/decisions.md, proving-key release).
    } else if (await download(opts.baseUrl ? `${opts.baseUrl}/${name}` : pin.url, part, pin.size, f)) report.resumed.push(name);
    const got = await sha256File(part);
    if (got !== pin.sha256) {
      rmSync(part, { force: true });
      throw new Error(`${name}: sha256 ${got} does not match pinned ${pin.sha256}; deleted`);
    }
    renameSync(part, final);
    report.downloaded.push(name);
    opts.log?.(`installed ${name}`);
  }
  return report;
}

/** Fast check (size + hash) that every asset is present; installs whatever is missing. */
export async function ensureArtifacts(opts: InstallOptions = {}): Promise<string> {
  return (await installArtifacts(opts)).dir;
}
export async function artifactsStatus(dir = defaultArtifactsDir()): Promise<Record<string, "ok" | "missing" | "bad-hash">> {
  const out: Record<string, "ok" | "missing" | "bad-hash"> = {};
  for (const [name, pin] of Object.entries(RELEASE.assets)) {
    const p = join(dir, name);
    out[name] = !existsSync(p) ? "missing" : (await sha256File(p)) === pin.sha256 ? "ok" : "bad-hash";
  }
  return out;
}
