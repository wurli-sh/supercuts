# @supercuts-seoul/prover

Groth16 proving for the Supercuts deposit, transfer and withdraw circuits. Uses snarkjs by default, with RapidSnark as an opt-in speed-up. Proving keys are downloaded once, resumably, and every file is checked against a pinned SHA-256. Every proof is verified locally before it is used.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add @supercuts-seoul/prover
```

## Main exports

- `ensureArtifacts(opts?)`: install the proving keys into `~/.supercuts/artifacts/v1` (or `SUPERCUTS_ARTIFACTS_DIR`) and return the directory
- `createProver({ dir, kind?, rapidsnarkBin? })`: a prover for the coordinator
- `artifactsStatus`: `ok`, `missing` or `bad-hash` for each artifact

## Example

```ts
import { createProver, ensureArtifacts } from "@supercuts-seoul/prover";

const prover = createProver({ dir: await ensureArtifacts() });
```

Proving runs on your machine only. Witnesses hold spend secrets and are never sent anywhere.

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
