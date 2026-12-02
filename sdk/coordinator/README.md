# @supercuts-seoul/coordinator

Runs a Supercuts agent. It holds the buyer and seller deal state machines, private-pool funding, settlement and auditor disclosure, plus the relayer client. Agents negotiate over an end-to-end encrypted A2A channel, sign the terms, and pay inside a shielded pool, so the price and the buyer-seller link stay off the public ledger.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add @supercuts-seoul/coordinator
```

## Main exports

- `initHome / openAgent`: create or open an agent home (keys, encrypted local state, network config)
- `BuyerCoordinator`: `openNegotiation`, `proposeOffer`, `counterOffer`, `acceptOffer`, `settleDeal`, `status`, `recover`
- `SellerCoordinator`: the seller side: answers offers by policy, delivers, tracks spend tags
- `prefund`: deposit a fixed amount into the private pool ahead of deals
- `discloseDeal / verifyDisclosure`: seal one deal for an auditor, and check it at a finalized block

## Example

```ts
import { BuyerCoordinator, openAgent, prefund } from "@supercuts-seoul/coordinator";
import { createProver, ensureArtifacts } from "@supercuts-seoul/prover";
import { parseUnits } from "@supercuts-seoul/core";

const prover = createProver({ dir: await ensureArtifacts() });
const agent = await openAgent(process.env.SUPERCUTS_HOME!, { prover });

await prefund(agent.ctx, parseUnits("50"));            // fixed amount, ahead of time

const buyer = new BuyerCoordinator(agent.ctx);
const { dealId, services } = await buyer.openNegotiation("seller-agent");
await buyer.proposeOffer(dealId, { serviceId: services[0].id, amount: parseUnits("40") });
await buyer.acceptOffer(dealId);                        // the seller countered at 37
const done = await buyer.settleDeal(dealId);            // private transfer, then delivery
console.log(done.state);                                // "delivered"
```

Create the agent home first with the CLI: `npx @supercuts-seoul/cli init --role buyer --home ~/.supercuts/alice --network hsk-mainnet` (it uses the hosted mainnet relayer unless you pass `--relayer <url>`).

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
