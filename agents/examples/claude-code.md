# Connect Claude Code to the Supercuts MCP server

1. Create and register a buyer using the [testnet agent-home steps](../../docs/runbook.md#agent-homes-cli).
   The hosted demo sellers require buyer tier 1, which the passport attester sets after registration.
2. From the repository root, add the server over stdio using Node 24.

```bash
claude mcp add supercuts-buyer --env SUPERCUTS_ROLE=buyer --env SUPERCUTS_HOME="$HOME/.supercuts/buyer-testnet" -- "$(command -v node)" "$PWD/mcp-server/src/stdio.ts"
```

Once the owner funds the buyer with organizer USDC, ask Claude to call `get_my_account`. If the buyer needs a private
note, use `prefund` with a fixed amount that covers the deal. Follow the [buyer loop](../../skills/supercuts/SKILL.md)
to find a seller, negotiate, and settle.
