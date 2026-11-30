# @supercuts-seoul/core

Shared primitives for Supercuts: USDC amounts and the fixed deposit sizes, deal agreements and their EdDSA (Baby Jubjub) signatures, Poseidon hashing, note commitments and nullifiers. Every other Supercuts package builds on it.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add @supercuts-seoul/core
```

## Main exports

- `FIXED_AMOUNTS`: the deposit and withdrawal sizes (1, 5, 10, 50, 100 USDC) in base units
- `parseUnits / formatUnits`: convert between `"3.7"` and `3700000n` (6 decimals)
- `signAgreement`: sign the accepted deal terms (EdDSA over Poseidon, verifiable in-circuit)
- `dealCommitment / noteCommitment`: the Poseidon commitments the circuits prove against
- `initCrypto`: must be awaited once before any hashing or signing

## Example

```ts
import { initCrypto, parseUnits, formatUnits, FIXED_AMOUNTS } from "@supercuts-seoul/core";

await initCrypto();
parseUnits("3.7");               // 3700000n
formatUnits(FIXED_AMOUNTS[1]);   // "5"
```

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
