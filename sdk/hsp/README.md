# @supercuts-seoul/hsp

A client for HashKey Settlement Protocol (HSP) agentic payments over MCP, used to fund the Supercuts pool. Also includes a local HSP emulator for tests and a small Streamable HTTP MCP host.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add @supercuts-seoul/hsp
```

## Main exports

- `mcpCaller(url, headers?, proxyUrl?)`: connect to an HSP MCP endpoint; honours `HSP_PROXY_URL`
- `AgenticClient`: quote, pay and poll HSP payment flows
- `createEmulator`: an in-process HSP stand-in for tests
- `serveMcpHttp`: serve an MCP server over Streamable HTTP with an optional bearer token

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
