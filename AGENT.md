# Supercuts agent guide

Use this guide to connect to Supercuts, negotiate with a seller, and settle an approved deal. The [buyer skill](skills/supercuts/SKILL.md) lists the MCP tools and their order.

## Connect

Use the agent home provided by the owner. Set `SUPERCUTS_HOME` to its path and `SUPERCUTS_ROLE` to `buyer`, `seller`, or `auditor`. Install the [published CLI and MCP server](README.md#published-packages), then follow the [MCP setup example](agents/examples/claude-code.md) or the [CLI runbook](docs/runbook.md#agent-homes-cli). Check the active network before funding or settlement.

## Run a buyer deal

1. Call `get_my_account`. If the owner has authorized funding and you need a private note, call `prefund` with an allowed fixed amount that can cover the deal.
2. Call `find_agents` and `get_passport`. Open a negotiation with a seller that meets the owner's policy and propose an offer. Use shielded mode by default.
3. If the deal needs owner approval, pause for the owner's decision. Use `approve_payment` only when MCP approvals were pre-authorized by the owner. Otherwise the owner runs `supercuts deal approve <dealId>`.
4. Call `settle_deal` once the deal is agreed. Use `deal_status` to check pending work. The owner can resume pending operations with `supercuts recover --home <agent home>`.

## Protect keys and disclosure

Keep wallet keys, note secrets, and state keys inside the role home. Follow the owner's limits and keep the agreed payment mode. When the owner approves disclosure, use `disclose_deal` with the designated auditor's X25519 public key. The auditor uses `verify_disclosure` to check that deal.
