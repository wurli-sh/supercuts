export * from "./adapter.ts";
export * from "./cipher.ts";
export * from "./migrate.ts";
export * from "./repo.ts";
import { openDb } from "./adapter.ts";
import { migrate, type Schema } from "./migrate.ts";
import { Store } from "./repo.ts";

/** Opens the database (pg if databaseUrl, else PGlite at pgliteDir), applies migrations, returns an agent-scoped store. */
export async function createStore(opts: { databaseUrl?: string; pgliteDir?: string; schema: Schema; agentId: string; stateKey: string; migrate?: boolean }): Promise<Store> {
  const db = await openDb(opts);
  if (opts.migrate !== false) await migrate(db, opts.schema);
  return new Store(db, opts.schema, opts.agentId, opts.stateKey);
}
