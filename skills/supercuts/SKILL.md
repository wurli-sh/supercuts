---
name: supercuts
description: Drive the Supercuts MCP tools to find a seller, negotiate privately, pay (shielded by default) and get the delivery on HSK Chain, then optionally disclose one deal to an auditor.
---

# Supercuts buyer loop

Connect to the `supercuts-mcp` server with `SUPERCUTS_ROLE=buyer` and `SUPERCUTS_HOME=<your agent home>`.

## Order of the loop

1. `get_my_account`: check the public USDC balance and the private (shielded) balance.
2. `prefund` a fixed amount (1, 5, 10, 50 or 100) **before** dealing. Pre-funding keeps the deposit off the
   deal path and reduces the risk of linking a deposit to a deal by timing.
3. `find_agents`, then `get_passport` for a candidate seller (tier, endpoint, policy).
4. `open_negotiation` with the seller's handle. It refuses if the seller's agent card does not match its passport.
5. `propose_offer` (service, amount, mode). Mode defaults to `shielded`.
6. If the seller counters: `accept_offer`, or `counter_offer` with a new amount.
7. If the state is `needs-owner-approval`, ask the owner to decide. The owner can run `supercuts deal approve <dealId>`.
   Use `approve_payment` only if the owner pre-authorized MCP approvals with `SUPERCUTS_MCP_APPROVALS=owner-preauthorized`.
8. When the state is `agreed`: `settle_deal`. It pays and waits for the delivery.
9. `deal_status` at any time. `disclose_deal` to hand one deal to an auditor's X25519 key.

## Safety rules

- **Never downgrade the mode.** Do not switch a deal to `public` to make it go through; the policy decides.
- **Check pending operations with `deal_status`.** To resume a pending buyer operation from the journal, the owner runs
  `supercuts recover --home <agent home>`.
- Amounts are USDC strings ("37", "3.7"). Deposits and withdrawals are fixed amounts only.
- One input note per payment: if no private note covers a deal, the payment funds the smallest fixed amount that
  does. A shielded deal above 100 needs an existing input note that covers the whole amount.
- Tools never return keys or note secrets. Do not ask for them.

## Seller and auditor roles

- `SUPERCUTS_ROLE=seller`: `list_negotiations`, `deal_status`, `disclose_deal`. Offers are answered by the seller
  policy automatically; withdrawals run on the owner's machine with `supercuts seller withdraw`.
- `SUPERCUTS_ROLE=auditor`: `verify_disclosure` checks the terms, both signatures, the transcript and the on-chain
  settlement at a finalized block.
