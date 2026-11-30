# @supercuts-seoul/evm

The chain layer for Supercuts on HashKey Chain: network settings, the public deployments (bundled), viem clients for the shielded pool and the passport registry, EIP-3009 transfer authorizations, confirmation waits and Merkle tree sync.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add @supercuts-seoul/evm
```

## Main exports

- `network(name, rpc?)`: `hsk-mainnet` (177), `hsk-testnet` / `hsp-testnet` (133) or `local`
- `loadDeployment(name)`: contract addresses for a network; set `SUPERCUTS_CONFIG_DIR` to use your own `deployments/<name>.json`
- `publicClient / Contracts`: viem clients and typed pool and passport calls
- `signAuthorization`: EIP-3009 `transferWithAuthorization` for gasless deposits
- `syncTree / waitFor`: rebuild the pool's Merkle tree from events; wait for confirmations

## Example

```ts
import { loadDeployment, network, publicClient } from "@supercuts-seoul/evm";

const net = network("hsk-mainnet");
const d = loadDeployment("hsk-mainnet");
const pub = publicClient(net);
console.log(d.pool, await pub.getBlockNumber());
```

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
