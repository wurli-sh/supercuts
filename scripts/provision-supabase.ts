// pnpm provision:supabase [--apply]   (H-4, D-25, P2.7)
// Finalizes the hosted database in the EXISTING Supabase project `supercuts-seoul` (never creates one) through the
// Supabase Management API with SUPABASE_ACCESS_TOKEN from the git-ignored .env:
//   - runs the same migrations as Docker Postgres (`migrateHosted`: relayer + sellers schemas, roles, grants);
//   - sets the supercuts_relayer / supercuts_sellers passwords (generated once, kept in ~/.supercuts/hosted/testnet.json);
//   - connects as each role through the Supavisor pooler (IPv4, what Render uses) and checks D-25 separation.
// Without --apply it only reads (project, pooler, current schemas and roles). Prints JSON, never a secret.
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { migrateHosted, openPg, setRolePassword, type Db, type Queryable, type Row } from "@supercuts-seoul/store";
import { envValue, out, root, today } from "./lib/ops.ts";
import { loadSecrets, newPassword, roleUrl, saveSecrets } from "./lib/hosted-secrets.ts";

const apply = process.argv.includes("--apply");
const ENV = process.env.HOSTED_ENV ?? "testnet";
const PROJECT = process.env.SUPABASE_PROJECT ?? "supercuts-seoul";
const API = "https://api.supabase.com/v1";
const token = envValue("SUPABASE_ACCESS_TOKEN");
if (!token) out({ ok: false, error: "SUPABASE_ACCESS_TOKEN missing from .env (H-4)" }, false);
const H = { authorization: `Bearer ${token}`, "content-type": "application/json" };

async function api<T>(path: string, init?: RequestInit): Promise<T> {
  const r = await fetch(`${API}${path}`, { ...init, headers: H, signal: AbortSignal.timeout(60_000) });
  const text = await r.text();
  if (!r.ok) throw new Error(`Supabase API ${init?.method ?? "GET"} ${path.replace(/projects\/\w+/, "projects/<ref>")}: HTTP ${r.status} ${text.slice(0, 200)}`);
  return (text ? JSON.parse(text) : null) as T;
}

/** Inlines $n parameters as SQL literals (text/number/bool/null only; the migrations use a text id). */
export function inline(sql: string, params: unknown[] = []): string {
  return sql.replace(/\$(\d+)/g, (_m, i) => {
    const v = params[Number(i) - 1];
    if (v === null || v === undefined) return "null";
    if (typeof v === "number" || typeof v === "bigint") return String(v);
    if (typeof v === "boolean") return v ? "true" : "false";
    if (typeof v === "string") return `'${v.replaceAll("'", "''")}'`;
    throw new Error(`cannot inline ${typeof v}`);
  });
}

/** A Db over the Management API query endpoint: each query is one request; a transaction is one begin..commit request. */
function managementDb(ref: string): Db {
  const run = async <T extends Row>(sql: string) => (await api<T[]>(`/projects/${ref}/database/query`, { method: "POST", body: JSON.stringify({ query: sql }) })) ?? [];
  return {
    kind: "pg",
    query: <T extends Row>(sql: string, params?: unknown[]) => run<T>(inline(sql, params)),
    async transaction<T>(fn: (tx: Queryable) => Promise<T>): Promise<T> {
      const stmts: string[] = [];
      const res = await fn({ query: async <R extends Row>(sql: string, params?: unknown[]) => { stmts.push(inline(sql, params)); return [] as R[]; } });
      await run(`begin;\n${stmts.map((s) => s.replace(/;\s*$/, "")).join(";\n")};\ncommit;`);
      return res;
    },
    async close() {},
  };
}

const projects = await api<{ id: string; name: string; region: string; status: string }[]>("/projects");
const project = projects.find((p) => p.name === PROJECT);
if (!project) out({ ok: false, error: `no Supabase project named ${PROJECT}; refusing to create one (provision it once, then rerun)` }, false);
const ref = project!.id;
const poolers = await api<{ database_type: string; db_host: string; db_port: number; pool_mode: string }[]>(`/projects/${ref}/config/database/pooler`);
const pooler = poolers.find((p) => p.database_type === "PRIMARY") ?? poolers[0];
const db = managementDb(ref);
const state = async () => (await db.query<{ schemas: string | null; roles: string | null }>(
  "select (select string_agg(nspname, ',' order by nspname) from pg_namespace where nspname in ('relayer','sellers')) as schemas, (select string_agg(rolname, ',' order by rolname) from pg_roles where rolname like 'supercuts\\_%') as roles"))[0];
const before = await state();
const report: Record<string, unknown> = { project: PROJECT, ref, region: project!.region, status: project!.status, pooler: { host: pooler.db_host, port: pooler.db_port, mode: pooler.pool_mode }, before };

if (!apply) out({ ok: true, dryRun: true, ...report, next: "pnpm provision:supabase --apply" }, true);

// 1. migrations + roles (idempotent: schema_migrations records what ran)
await migrateHosted(db);
// 2. role passwords: generated once, reused on reruns
const sec = loadSecrets(ENV);
sec.supabase = {
  ref, poolerHost: pooler.db_host, poolerPort: pooler.db_port,
  relayerPassword: sec.supabase?.relayerPassword ?? newPassword(), sellersPassword: sec.supabase?.sellersPassword ?? newPassword(),
};
await setRolePassword(db, "supercuts_relayer", sec.supabase.relayerPassword);
await setRolePassword(db, "supercuts_sellers", sec.supabase.sellersPassword);
saveSecrets(sec);
const after = await state();

// 3. verify through the pooler as each role (what the Render services will do)
const checks: Record<string, boolean | string> = {};
const tryConnect = async (role: "supercuts_relayer" | "supercuts_sellers") => {
  let lastErr = "";
  for (let i = 0; i < 6; i++) { // a new role can take a few seconds to reach the pooler's auth cache
    try { const c = await openPg(roleUrl(sec.supabase!, role)); await c.query("select 1"); return c; } catch (e) { lastErr = (e as Error).message; await new Promise((r) => setTimeout(r, 5_000)); }
  }
  throw new Error(`${role} cannot connect through the pooler: ${lastErr.replace(/postgres(ql)?:\/\/\S+/g, "<url>")}`);
};
const denied = async (c: Db, q: string) => { try { await c.query(q); return false; } catch (e) { return /permission denied/.test((e as Error).message); } };
const rel = await tryConnect("supercuts_relayer");
const selr = await tryConnect("supercuts_sellers");
try {
  checks["relayer role reads its own schema"] = (await rel.query("select count(*) from relayer.schema_migrations")).length === 1;
  checks["sellers role reads its own schema"] = (await selr.query("select count(*) from sellers.schema_migrations")).length === 1;
  checks["relayer role cannot read sellers"] = await denied(rel, "select * from sellers.deals limit 1");
  checks["sellers role cannot read relayer"] = await denied(selr, "select * from relayer.operations limit 1");
  checks["no spend_secrets table on hosted schemas"] = Number((await db.query<{ n: number }>("select count(*)::int n from information_schema.tables where table_schema in ('relayer','sellers') and table_name = 'spend_secrets'"))[0].n) === 0;
  checks["anon/authenticated have no access to relayer or sellers"] = Number((await db.query<{ n: number }>("select count(*)::int n from information_schema.role_table_grants where table_schema in ('relayer','sellers') and grantee in ('anon','authenticated','public','PUBLIC')"))[0].n) === 0;
} finally { await Promise.all([rel.close(), selr.close()]); }

const ok = Object.values(checks).every((v) => v === true);
const evidence = { checkedAt: new Date().toISOString(), ...report, after, checks, secretsStoredAt: `~/.supercuts/hosted/${ENV}.json (0600, not committed)`, resourcesChanged: true };
mkdirSync(resolve(root, "docs/evidence"), { recursive: true });
writeFileSync(resolve(root, `docs/evidence/supabase-provision-${today()}.json`), JSON.stringify(evidence, null, 2) + "\n");
out({ ok, ...evidence }, ok);
