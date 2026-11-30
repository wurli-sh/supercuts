// pnpm --filter @supercuts-seoul/store migrate -- <schema> [--hosted]   (DATABASE_URL or PGLITE_DIR)
import { openDb } from "./adapter.ts";
import { assertSchema, migrate, migrateHosted } from "./migrate.ts";

const [schema, flag] = process.argv.slice(2);
const db = await openDb({ databaseUrl: process.env.DATABASE_URL, pgliteDir: process.env.PGLITE_DIR });
if (flag === "--hosted") await migrateHosted(db);
else {
  assertSchema(schema);
  console.log(JSON.stringify({ schema, applied: await migrate(db, schema) }));
}
await db.close();
