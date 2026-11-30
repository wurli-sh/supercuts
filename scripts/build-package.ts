// Builds one publishable workspace package into dist/ (run from the package directory, also as `prepack`):
//   - esbuild bundles src/index.ts, every publishConfig.bin target and src/child.ts (prover) into ESM .js. Dependencies stay
//     external; JSON imports (config/networks.json, artifacts.json, public deployments) are inlined.
//   - tsc emits .d.ts for src/, then relative `.ts` specifiers are rewritten to `.js`.
//   - the root LICENSE is copied in so the tarball carries it.
// Dev and tests keep importing src/*.ts directly; publishConfig points the published package at dist/.
import { execFileSync } from "node:child_process";
import { copyFileSync, existsSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join, relative, resolve } from "node:path";
import { build } from "esbuild";

const pkgDir = process.cwd();
const root = resolve(import.meta.dirname, "..");
const pkg = JSON.parse(readFileSync(join(pkgDir, "package.json"), "utf8")) as {
  name: string; publishConfig?: { bin?: Record<string, string> };
};
const dist = join(pkgDir, "dist");
rmSync(dist, { recursive: true, force: true });

const entries = ["src/index.ts"];
for (const target of Object.values(pkg.publishConfig?.bin ?? {})) entries.push(target.replace(/^\.\/dist\//, "src/").replace(/\.js$/, ".ts"));
if (existsSync(join(pkgDir, "src/child.ts"))) entries.push("src/child.ts");
for (const e of entries) if (!existsSync(join(pkgDir, e))) throw new Error(`${pkg.name}: missing entry ${e}`);

await build({
  entryPoints: entries, outdir: dist, outbase: "src", bundle: true, splitting: true, format: "esm", platform: "node", target: "node24",
  packages: "external", logLevel: "warning", legalComments: "inline",
  chunkNames: "[name]-[hash]", // keep chunks in dist/ itself: import.meta.dirname is dist/ everywhere (prover spawns dist/child.js)
});

// Declarations: a throwaway tsconfig limited to src/ (tests excluded), plus the repo's ambient types.
const tsconfig = join(pkgDir, ".tsconfig.build.json");
writeFileSync(tsconfig, JSON.stringify({
  extends: relative(pkgDir, join(root, "tsconfig.base.json")),
  compilerOptions: { noEmit: false, declaration: true, emitDeclarationOnly: true, outDir: "dist", rootDir: "src" },
  include: ["src", relative(pkgDir, join(root, "types"))],
}));
try {
  execFileSync(join(root, "node_modules/.bin/tsc"), ["-p", tsconfig], { cwd: pkgDir, stdio: "inherit" });
} finally {
  rmSync(tsconfig, { force: true });
}
const walk = (d: string): string[] => readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
for (const f of walk(dist).filter((f) => f.endsWith(".d.ts"))) {
  const s = readFileSync(f, "utf8");
  const t = s.replace(/((?:from|import)\s*\(?\s*["'])(\.{1,2}\/[^"']+?)\.ts(["'])/g, "$1$2.js$3");
  if (t !== s) writeFileSync(f, t);
}
copyFileSync(join(root, "LICENSE"), join(pkgDir, "LICENSE"));
console.log(`${pkg.name}: built ${entries.join(", ")}`);
