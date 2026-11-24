// Bundles a service entry into one ESM file for its Docker image (no workspace links or TS at runtime).
// Usage (from the service folder): node ../../scripts/bundle.mjs src/server.ts dist/server.js
import { build } from "esbuild";
const [entry, outfile] = process.argv.slice(2);
const r = await build({
  entryPoints: [entry], outfile, bundle: true, platform: "node", format: "esm", target: "node24", metafile: true, logLevel: "warning",
  external: ["pg-native"], banner: { js: "import { createRequire as __cr } from 'node:module'; const require = __cr(import.meta.url);" },
});
const bad = Object.keys(r.metafile.inputs).filter((i) => /snarkjs|sdk\/prover/.test(i));
if (bad.length) { console.error("refusing: prover code in a service bundle (D-29)", bad); process.exit(1); }
console.log(JSON.stringify({ outfile, inputs: Object.keys(r.metafile.inputs).length }));
