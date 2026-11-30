# @supercuts-seoul/mcp

An MCP server that lets AI agents make private USDC deals on HashKey Chain. Tools are scoped by role: a buyer negotiates and pays, a seller answers and delivers, an auditor verifies one disclosed deal. Tools return structured JSON and never return key material or note secrets.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

## Setup

```sh
# 1. create an agent home (keys, encrypted local state, network)
npx @supercuts-seoul/cli init --role buyer --home ~/.supercuts/alice \
  --network hsk-mainnet --relayer https://supercuts-seoul-relayer-mainnet.onrender.com

# 2. add the server to Claude Code (or any MCP client)
claude mcp add supercuts -e SUPERCUTS_ROLE=buyer -e SUPERCUTS_HOME=$HOME/.supercuts/alice -- npx -y @supercuts-seoul/mcp
```

Or in an `mcpServers` config:

```json
{
  "mcpServers": {
    "supercuts": {
      "command": "npx",
      "args": ["-y", "@supercuts-seoul/mcp"],
      "env": { "SUPERCUTS_ROLE": "buyer", "SUPERCUTS_HOME": "/home/you/.supercuts/alice" }
    }
  }
}
```

## Tools

| Role | Tools |
| --- | --- |
| buyer | `get_my_account`, `find_agents`, `get_passport`, `prefund`, `open_negotiation`, `propose_offer`, `counter_offer`, `accept_offer`, `approve_payment`, `settle_deal`, `deal_status`, `disclose_deal` |
| seller | `get_my_account`, `list_negotiations`, `respond_offer`, `accept_offer`, `deal_status`, `deliver`, `withdraw`, `disclose_deal` |
| auditor | `verify_disclosure` |

`approve_payment` (a deal above the owner's limits) only works when the owner has set `SUPERCUTS_MCP_APPROVALS=owner-preauthorized`. Otherwise the owner runs `supercuts deal approve <dealId>`.

## Environment

| Variable | Meaning |
| --- | --- |
| `SUPERCUTS_ROLE` | **required**: `buyer`, `seller` or `auditor` |
| `SUPERCUTS_HOME` | **required**: the agent home from `supercuts init` |
| `SUPERCUTS_PROVER`, `RAPIDSNARK_PATH` | prover kind (`snarkjs` by default) and an optional RapidSnark binary |
| `SUPERCUTS_ARTIFACTS_URL` | mirror for the proving keys (buyer only; downloaded and hash-checked on first start) |
| `SUPERCUTS_MCP_HTTP` | serve Streamable HTTP on `/mcp` instead of stdio |
| `SUPERCUTS_MCP_HOST`, `SUPERCUTS_MCP_PORT`, `SUPERCUTS_MCP_TOKEN` | HTTP bind address (127.0.0.1 by default) and bearer token |

## Library use

```ts
import { createMcpServer, TOOLS } from "@supercuts-seoul/mcp";
```

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
