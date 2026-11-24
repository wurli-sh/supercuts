import { readdirSync, readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { Db } from "./adapter.ts";

export type Schema = "relayer" | "sellers" | "local";
export const SCHEMAS: readonly Schema[] = ["relayer", "sellers", "local"];
const dir = process.env.SUPERCUTS_MIGRATIONS_DIR ?? resolve(import.meta.dirname, "../migrations");

export function assertSchema(s: string): asserts s is Schema {
  if (!SCHEMAS.includes(s as Schema)) throw new Error(`bad schema ${s}`);
}

async function apply(db: Db, schema: Schema, folder: string, prefix: string): Promise<string[]> {
  const path = resolve(dir, folder);
  const files = readdirSync(path).filter((f) => f.endsWith(".sql")).sort();
  const applied: string[] = [];
  for (const f of files) {
    const id = `${prefix}${f}`;
    const done = await db.query(`select 1 from ${schema}.schema_migrations where id = $1`, [id]);
    if (done.length) continue;
    const sql = readFileSync(resolve(path, f), "utf8").replaceAll("__S__", schema);
    await db.transaction(async (tx) => {
      for (const stmt of splitSql(sql)) await tx.query(stmt);
      await tx.query(`insert into ${schema}.schema_migrations (id) values ($1)`, [id]);
    });
    applied.push(id);
  }
  return applied;
}

/** Splits on semicolons outside $$ blocks. */
function splitSql(sql: string): string[] {
  const out: string[] = [];
  let cur = "";
  let inDollar = false;
  for (const line of sql.split("\n")) {
    if (line.trim().startsWith("--")) continue;
    cur += `${line}\n`;
    if ((line.match(/\$\$/g) ?? []).length % 2 === 1) inDollar = !inDollar;
    if (!inDollar && line.trimEnd().endsWith(";")) {
      out.push(cur.trim());
      cur = "";
    }
  }
  if (cur.trim()) out.push(cur.trim());
  return out;
}

/** Forward-only migrations into one schema. `local` additionally gets the owner-only spend_secrets table. */
export async function migrate(db: Db, schema: Schema): Promise<string[]> {
  assertSchema(schema);
  await db.query(`create schema if not exists ${schema}`);
  await db.query(`create table if not exists ${schema}.schema_migrations (id text primary key, applied_at timestamptz not null default now())`);
  const applied = await apply(db, schema, ".", "");
  if (schema === "local") applied.push(...(await apply(db, schema, "local", "local/")));
  return applied;
}

/** Roles and grants (Supabase / Docker only). Needs the relayer and sellers schemas to exist. */
export async function migrateHosted(db: Db): Promise<void> {
  if (db.kind !== "pg") throw new Error("hosted migrations need server Postgres");
  await migrate(db, "relayer");
  await migrate(db, "sellers");
  const sql = readFileSync(resolve(dir, "hosted/001_roles.sql"), "utf8");
  for (const stmt of splitSql(sql)) await db.query(stmt);
}

export async function setRolePassword(db: Db, role: "supercuts_relayer" | "supercuts_sellers", password: string): Promise<void> {
  if (!/^[A-Za-z0-9_-]{16,128}$/.test(password)) throw new Error("role password must be 16-128 url-safe chars");
  await db.query(`alter role ${role} with password '${password}'`);
}
