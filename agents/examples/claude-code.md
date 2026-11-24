# Connect Claude Code to the Supercuts MCP server

1. Create an agent home: `node packaging/supercuts-cli/src/main.ts init --role buyer --home ~/.supercuts/buyer --network hsk-testnet --relayer <relayer url>`.
2. Register the passport: `node packaging/supercuts-cli/src/main.ts passport register --home ~/.supercuts/buyer --handle my-buyer`.
3. Add the server (stdio):

```bash
claude mcp add supercuts-buyer --env SUPERCUTS_ROLE=buyer --env SUPERCUTS_HOME=$HOME/.supercuts/buyer -- node /path/to/repo/mcp-server/src/stdio.ts
```

Then ask Claude to `prefund` 50, `find_agents`, and run a deal. See `skills/supercuts/SKILL.md` for the loop and the safety rules.
