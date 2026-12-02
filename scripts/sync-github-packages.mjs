import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { PUBLISHED } from "./release-packages.mjs";

const npm = "https://registry.npmjs.org";
const github = "https://npm.pkg.github.com";
const sourceScope = "@supercuts-seoul/";
const targetScope = "@wurli-sh/";
const repository = "https://github.com/wurli-sh/supercuts-seoul.git";
const mode = process.argv[2];
if (mode !== "--check" && mode !== "--publish") {
  throw new Error("Use --check to test the mirror tarballs or --publish to sync GitHub Packages");
}
const token = process.env.GITHUB_PACKAGES_TOKEN;
if (mode === "--publish" && !token) throw new Error("GITHUB_PACKAGES_TOKEN is required");

const names = PUBLISHED.map((dir) => JSON.parse(
  readFileSync(new URL(`../${dir}/package.json`, import.meta.url), "utf8"),
).name);
const { packageManager } = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const mirrors = new Map(names.map((name) => [name, name.replace(sourceScope, targetScope)]));
const work = mkdtempSync(join(tmpdir(), "supercuts-github-packages-"));
const userconfig = join(work, ".npmrc");
const env = { ...process.env, NPM_CONFIG_USERCONFIG: userconfig };
const pnpm = (args) => execFileSync("pnpm", args, { cwd: work, env, stdio: "inherit" });
const digest = (data, algorithm, encoding) => createHash(algorithm).update(data).digest(encoding);

async function metadata(registry, name) {
  const response = await fetch(`${registry}/${name.replace("/", "%2f")}`, {
    headers: registry === github ? { authorization: `Bearer ${token}` } : {},
    redirect: "error",
    signal: AbortSignal.timeout(30_000),
  });
  if (registry === github && response.status === 404) return {};
  if (!response.ok) throw new Error(`${registry}: ${name} returned HTTP ${response.status}`);
  return response.json();
}

async function prepare(name, version, dist) {
  const url = new URL(dist.tarball);
  if (url.origin !== npm) throw new Error(`Unexpected tarball registry for ${name}@${version}`);
  const response = await fetch(url, { redirect: "error", signal: AbortSignal.timeout(60_000) });
  if (!response.ok) throw new Error(`${name}@${version} tarball returned HTTP ${response.status}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (`sha512-${digest(bytes, "sha512", "base64")}` !== dist.integrity) {
    throw new Error(`Integrity mismatch for ${name}@${version}`);
  }

  const target = mirrors.get(name);
  const filename = `${target.split("/")[1]}-${version}.tgz`;
  const archive = join(work, filename);
  const staging = mkdtempSync(join(work, "tar-"));
  writeFileSync(archive, bytes);
  execFileSync("tar", ["-xzf", archive, "-C", staging]);
  const manifestPath = join(staging, "package/package.json");
  const manifest = JSON.parse(readFileSync(manifestPath, "utf8"));
  if (manifest.name !== name || manifest.version !== version || manifest.repository?.url !== `git+${repository}`) {
    throw new Error(`Unexpected manifest in ${name}@${version}`);
  }
  manifest.name = target;
  manifest.publishConfig = { registry: github };
  // Preserve import specifiers in the published JS and declarations with dependency aliases.
  for (const field of ["dependencies", "optionalDependencies", "peerDependencies", "devDependencies"]) {
    for (const [dependency, range] of Object.entries(manifest[field] ?? {})) {
      if (!dependency.startsWith(sourceScope)) continue;
      if (!mirrors.has(dependency)) throw new Error(`No GitHub mirror for ${dependency}`);
      manifest[field][dependency] = `npm:${mirrors.get(dependency)}@${range}`;
    }
  }
  writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`);
  execFileSync("tar", [
    "--sort=name", "--mtime=@0", "--owner=0", "--group=0", "--numeric-owner",
    "--format=gnu", "-czf", archive, "-C", staging, "package",
  ]);
  rmSync(staging, { recursive: true });
  return filename;
}

function verifyVersion(packument, target, version, archive) {
  const dist = packument.versions?.[version]?.dist;
  const bytes = readFileSync(join(work, archive));
  const matches = dist?.integrity
    ? dist.integrity === `sha512-${digest(bytes, "sha512", "base64")}`
    : dist?.shasum === digest(bytes, "sha1", "hex");
  if (!matches) throw new Error(`GitHub tarball differs or is missing for ${target}@${version}`);
}

try {
  writeFileSync(join(work, "package.json"), JSON.stringify({ private: true, packageManager }));
  writeFileSync(userconfig, mode === "--publish"
    ? `${targetScope.slice(0, -1)}:registry=${github}\n//npm.pkg.github.com/:_authToken=\${GITHUB_PACKAGES_TOKEN}\n`
    : "");
  const releases = [];
  for (const [source, target] of mirrors) {
    const packument = await metadata(npm, source);
    const tags = packument["dist-tags"];
    const versions = [];
    // The 0.0.0-stage scope-registration placeholders have no project release code.
    for (const [version, { dist }] of Object.entries(packument.versions)) {
      if (version === "0.0.0-stage") continue;
      versions.push({ version, archive: await prepare(source, version, dist) });
    }
    if (!versions.some(({ version }) => version === tags.latest)) throw new Error(`Missing latest release for ${source}`);
    releases.push({ target, tags, versions });
  }

  if (mode === "--check") {
    const latest = Object.fromEntries(releases.map(({ target, tags, versions }) =>
      [target, `file:./${versions.find(({ version }) => version === tags.latest).archive}`],
    ));
    const overrides = Object.fromEntries([...mirrors].map(([source, target]) => [source, latest[target]]));
    writeFileSync(join(work, "package.json"), JSON.stringify({ private: true, packageManager, dependencies: latest }));
    writeFileSync(join(work, "pnpm-workspace.yaml"), `overrides: ${JSON.stringify(overrides)}\nallowBuilds:\n  blake-hash: false\n`);
    pnpm(["install"]);
    writeFileSync(join(work, "imports.mjs"), Object.keys(latest).map((name) => `await import(${JSON.stringify(name)});`).join("\n"));
    execFileSync(process.execPath, ["imports.mjs"], { cwd: work, stdio: "inherit" });
    pnpm(["exec", "supercuts", "--version"]);
    console.log(`Checked ${releases.reduce((count, { versions }) => count + versions.length, 0)} mirror tarballs`);
  } else {
    for (const { target, tags, versions } of releases) {
      const existing = await metadata(github, target);
      for (const { version, archive } of versions) {
        if (existing.versions?.[version]) {
          verifyVersion(existing, target, version, archive);
        } else {
          pnpm(["publish", join(work, archive), "--ignore-scripts", "--no-git-checks"]);
        }
      }
      const published = await metadata(github, target);
      for (const [tag, version] of Object.entries(tags)) {
        if (published["dist-tags"]?.[tag] !== version) {
          pnpm(["dist-tag", "add", `${target}@${version}`, tag]);
        }
      }
      const verified = await metadata(github, target);
      for (const { version, archive } of versions) verifyVersion(verified, target, version, archive);
      for (const [tag, version] of Object.entries(tags)) {
        if (verified["dist-tags"]?.[tag] !== version) throw new Error(`GitHub tag ${target}@${tag} differs`);
      }
      console.log(`Verified ${target} (${versions.map(({ version }) => version).join(", ")})`);
    }
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
