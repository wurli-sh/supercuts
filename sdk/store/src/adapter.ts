// One query/transaction interface over two Postgres engines (D-6): `pg` when databaseUrl is set, PGlite otherwise.
import { mkdirSync } from "node:fs";

export type Row = Record<string, unknown>;
export interface Queryable {
  query<T extends Row = Row>(sql: string, params?: unknown[]): Promise<T[]>;
}
export interface Db extends Queryable {
  readonly kind: "pg" | "pglite";
  transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T>;
  close(): Promise<void>;
}

/** Normalises driver differences: bytea -> Uint8Array. */
function normRow(r: Row): Row {
  for (const k of Object.keys(r)) {
    const v = r[k];
    if (typeof Buffer !== "undefined" && Buffer.isBuffer(v)) r[k] = new Uint8Array(v);
  }
  return r;
}

export async function openPg(databaseUrl: string): Promise<Db> {
  const { default: pg } = await import("pg");
  // No named prepared statements: keeps the Supabase transaction pooler usable (P2.7).
  const pool = new pg.Pool({ connectionString: databaseUrl, max: 5 });
  const run = async <T extends Row>(c: { query: (s: string, p?: unknown[]) => Promise<{ rows: Row[] }> }, sql: string, params?: unknown[]) =>
    (await c.query(sql, params)).rows.map(normRow) as T[];
  return {
    kind: "pg",
    query: (sql, params) => run(pool, sql, params),
    async transaction(fn) {
      const client = await pool.connect();
      try {
        await client.query("begin");
        const out = await fn({ query: (sql, params) => run(client, sql, params) });
        await client.query("commit");
        return out;
      } catch (e) {
        await client.query("rollback").catch(() => {});
        throw e;
      } finally {
        client.release();
      }
    },
    close: () => pool.end(),
  };
}

export async function openPglite(dir?: string): Promise<Db> {
  const { PGlite } = await import("@electric-sql/pglite");
  if (dir) mkdirSync(dir, { recursive: true, mode: 0o700 });
  const db = new PGlite(dir);
  await db.waitReady;
  // PGlite is a single connection: serialise every top-level call through one queue.
  let tail: Promise<unknown> = Promise.resolve();
  const enqueue = <T>(fn: () => Promise<T>): Promise<T> => {
    const next = tail.then(fn, fn);
    tail = next.catch(() => {});
    return next;
  };
  type Q = { query: (s: string, p?: unknown[]) => Promise<{ rows: unknown[] }> };
  const run = async <T extends Row>(c: Q, sql: string, params?: unknown[]) => (await c.query(sql, params)).rows.map((r) => normRow(r as Row)) as T[];
  return {
    kind: "pglite",
    query: (sql, params) => enqueue(() => run(db, sql, params)),
    transaction: (fn) => enqueue(() => db.transaction((tx) => fn({ query: (sql, params) => run(tx, sql, params) }))),
    close: () => enqueue(() => db.close()),
  };
}

export async function openDb(opts: { databaseUrl?: string; pgliteDir?: string }): Promise<Db> {
  return opts.databaseUrl ? openPg(opts.databaseUrl) : openPglite(opts.pgliteDir);
}
