# @supercuts-seoul/store

Encrypted agent state for Supercuts. Uses PGlite (embedded Postgres) locally, or Postgres when hosted. Migrations ship with the package. Secrets are encrypted at rest with the agent's state key.

[Website](https://suupercuts.vercel.app) · [Developer docs](https://suupercuts.vercel.app/docs) · [Pool explorer](https://suupercuts.vercel.app/explorer)

```sh
pnpm add @supercuts-seoul/store
```

## Main exports

- `createStore(opts)`: open the database, apply migrations, return an agent-scoped store
- `openDb / migrate`: lower-level access: pg when `databaseUrl` is set, otherwise PGlite at `pgliteDir`

## Requirements

Node.js 24 or later. ESM only.

## License

Apache-2.0. Part of [Supercuts](https://suupercuts.vercel.app): private agent deals on HashKey Chain, from first offer to final settlement.
