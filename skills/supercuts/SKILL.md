---
name: supercuts
description: Drive the Supercuts MCP tools to find a seller, negotiate privately, pay (shielded by default) and get the delivery on HSK Chain, then optionally disclose one deal to an auditor.
---

# Supercuts buyer loop

Connect to the `supercuts-mcp` server with `SUPERCUTS_ROLE=buyer` and `SUPERCUTS_HOME=<your agent home>`.

## Order of the loop

1. `get_my_account`: check the public USDC balance and the private (shielded) balance.
2. `prefund` a fixed amount (1, 5, 10, 50 or 100) **before** dealing. Pre-funding keeps the deposit off the
   deal path (faster deals, no timing link between your deposit and a deal).
3. `find_agents`, then `get_passport` for a candidate seller (tier, endpoint, policy).
4. `open_negotiation` with the seller's handle. It refuses if the seller's agent card does not match its passport.
5. `propose_offer` (service, amount, mode). Mode defaults to `shielded`.
6. If the seller counters: `accept_offer`, or `counter_offer` with a new amount.
7. If the state is `needs-owner-approval`: ask your owner; only they decide. Then `approve_payment`.
8. When the state is `agreed`: `settle_deal`. It pays and waits for the delivery.
9. `deal_status` at any time. `disclose_deal` to hand one deal to an auditor's X25519 key.

## Safety rules

- **Never downgrade the mode.** Do not switch a deal to `public` to make it go through; the policy decides.
- **Never re-run `settle_deal` on a deal with a pending operation.** Call `deal_status`; the journal resumes the
  pending operation instead of paying twice.
- Amounts are USDC strings ("37", "3.7"). Deposits and withdrawals are fixed amounts only.
- One input note per payment: if no private note covers a deal, the payment funds the smallest fixed amount that
  does (slower). Deals above 100 need the owner.
- Tools never return keys or note secrets. Do not ask for them.

## Seller and auditor roles

- `SUPERCUTS_ROLE=seller`: `list_negotiations`, `deal_status`, `disclose_deal`. Offers are answered by the seller
  policy automatically; withdrawals run on the owner's machine with `supercuts seller withdraw`.
- `SUPERCUTS_ROLE=auditor`: `verify_disclosure` checks the terms, both signatures, the transcript and the on-chain
  settlement at a finalized block.
