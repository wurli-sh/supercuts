# Connect Claude Code to the Supercuts MCP server

1. Create and register a buyer using the [testnet agent-home steps](../../docs/runbook.md#agent-homes-cli).
   The hosted demo sellers require buyer tier 1, which the passport attester sets after registration.
2. With Node.js 24 and pnpm installed, add the [published MCP server](https://www.npmjs.com/package/@supercuts-seoul/mcp) over stdio.

```bash
pnpm add -g --ignore-scripts @supercuts-seoul/mcp
claude mcp add supercuts-buyer --env SUPERCUTS_ROLE=buyer --env SUPERCUTS_HOME="$HOME/.supercuts/buyer-testnet" -- "$(command -v supercuts-mcp)"
```

Once the owner funds the buyer with organizer USDC, ask Claude to call `get_my_account`. If the buyer needs a private
note, use `prefund` with a fixed amount that covers the deal. Follow the [buyer loop](../../skills/supercuts/SKILL.md)
to find a seller, negotiate, and settle.
