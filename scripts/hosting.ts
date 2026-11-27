// pnpm hosting:check [--record]  -> read-only: Render services for this repo, their /health, Supabase access. Changes nothing.
//   --record writes docs/evidence/hosting-health-<date>.json, only when both services are healthy (gate g2 reads it).
// pnpm hosting:warm [--redeploy] -> wakes both services (free tier sleeps) by polling /health with backoff for up to
//   10 minutes. --redeploy triggers `render deploys create` for a service still not healthy after 3 minutes (walrus hit
//   services that accept requests but never start). No scheduled keep-alive (plan P2.7).
// Service URLs: RELAYER_URL / SELLERS_URL if set, else the URL Render reports for the render.yaml services.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { envValue, out, root, today } from "./lib/ops.ts";

// HOSTED_ENV=mainnet targets the hsk-mainnet pair (D-43); the default is the hsp-testnet pair.
const SUFFIX = process.env.HOSTED_ENV === "mainnet" ? "-mainnet" : "";
const NAMES = { relayer: `supercuts-seoul-relayer${SUFFIX}`, sellers: `supercuts-seoul-sellers${SUFFIX}` } as const;
type Svc = { id: string; name: string; repo: string; branch: string; url: string; suspended: string };

// The repo is the identity of our services. Without a git remote, fall back to the Seoul repo (AGENTS.md) rather than
// matching services by name alone (supercuts-walrus has services with similar names).
function repoSlug(): string {
  if (process.env.HOSTING_REPO) return process.env.HOSTING_REPO;
  try {
    const u = execFileSync("git", ["remote", "get-url", "origin"], { cwd: root, encoding: "utf8" }).trim();
    return u.match(/(?:github\.com[:/]|^[\w.-]+:)([\w.-]+\/[\w.-]+?)(?:\.git)?$/)?.[1] ?? "wurli-sh/supercuts-seoul";
  } catch { return "wurli-sh/supercuts-seoul"; }
}

function renderServices(): { ok: true; services: Svc[] } | { ok: false; error: string } {
  try {
    const raw = execFileSync("render", ["services", "--output", "json"], { encoding: "utf8", timeout: 60_000, stdio: ["ignore", "pipe", "pipe"] });
    const list = JSON.parse(raw) as { service?: Record<string, any> }[];
    return {
      ok: true,
      services: list.filter((x) => x.service).map(({ service: s }) => ({
        id: s!.id, name: s!.name, repo: s!.repo ?? "", branch: s!.branch ?? "", url: s!.serviceDetails?.url ?? "", suspended: s!.suspended,
      })),
    };
  } catch (e) { return { ok: false, error: `render CLI: ${(e as Error).message.split("\n")[0]}` }; }
}

async function health(url: string): Promise<{ ok: boolean; status?: number; ms: number; error?: string }> {
  const t = Date.now();
  try {
    const r = await fetch(new URL("/health", url), { signal: AbortSignal.timeout(15_000), redirect: "error" });
    return { ok: r.ok, status: r.status, ms: Date.now() - t };
  } catch (e) { return { ok: false, ms: Date.now() - t, error: (e as Error).message }; }
}

async function supabase(): Promise<Record<string, unknown>> {
  const token = envValue("SUPABASE_ACCESS_TOKEN");
  if (!token) return { ok: false, error: "SUPABASE_ACCESS_TOKEN not set" };
  try {
    const r = await fetch("https://api.supabase.com/v1/projects", { headers: { authorization: `Bearer ${token}` }, signal: AbortSignal.timeout(20_000) });
    if (!r.ok) return { ok: false, httpStatus: r.status };
    const projects = (await r.json()) as { name: string; status?: string; region?: string }[];
    const seoul = projects.filter((p) => /supercuts/i.test(p.name));
    return { ok: true, projectCount: projects.length, supercutsProjects: seoul.map((p) => ({ name: p.name, status: p.status, region: p.region })) };
  } catch (e) { return { ok: false, error: (e as Error).message }; }
}

function locate(services: Svc[], slug: string) {
  const pick = (key: keyof typeof NAMES) => {
    const envUrl = process.env[`${key.toUpperCase()}_URL`];
    const svc = services.find((s) => s.name === NAMES[key] && s.repo.endsWith(`/${slug}`));
    return { key, name: NAMES[key], id: svc?.id ?? null, url: envUrl ?? svc?.url ?? null, repo: svc?.repo ?? null, suspended: svc?.suspended ?? null };
  };
  return [pick("relayer"), pick("sellers")];
}

const [mode, ...flags] = process.argv.slice(2);
const slug = repoSlug();
const rs = renderServices();
const services = rs.ok ? rs.services : [];
const targets = locate(services, slug);
// services named like ours but built from another repo (e.g. supercuts-walrus) must never be treated as ours
const lookalikes = services.filter((s) => /supercuts/i.test(s.name) && !s.repo.endsWith(`/${slug}`)).map((s) => ({ name: s.name, repo: s.repo }));

if (mode === "check") {
  const checks = await Promise.all(targets.map(async (t) => ({ ...t, health: t.url ? await health(t.url) : { ok: false, ms: 0, error: "not provisioned (no Render service for this repo, no *_URL env)" } })));
  const sb = await supabase();
  const ok = checks.every((c) => c.health.ok);
  const report = { checkedAt: new Date().toISOString(), repo: slug, render: rs.ok ? { ok: true, visibleServices: services.length } : rs, services: checks, lookalikes, supabase: sb, resourcesChanged: false };
  if (flags.includes("--record") && ok) {
    mkdirSync(resolve(root, "docs/evidence"), { recursive: true });
    writeFileSync(resolve(root, `docs/evidence/hosting-health-${SUFFIX ? "mainnet-" : ""}${today()}.json`), JSON.stringify(report, null, 2) + "\n");
  }
  out({ ok, ...report }, ok);
} else if (mode === "warm") {
  const redeploy = flags.includes("--redeploy");
  const start = Date.now();
  const state = await Promise.all(targets.map(async (t) => {
    if (!t.url) return { name: t.name, ok: false, error: "not provisioned" };
    let delay = 5_000, redeployed = false, last: Awaited<ReturnType<typeof health>> = { ok: false, ms: 0 };
    while (Date.now() - start < 600_000) {
      last = await health(t.url);
      if (last.ok) return { name: t.name, ok: true, secs: Math.round((Date.now() - start) / 1000), redeployed };
      if (redeploy && !redeployed && t.id && Date.now() - start > 180_000) {
        try { execFileSync("render", ["deploys", "create", t.id, "--confirm", "--output", "json"], { encoding: "utf8", timeout: 60_000 }); redeployed = true; }
        catch (e) { return { name: t.name, ok: false, error: `redeploy failed: ${(e as Error).message.split("\n")[0]}` }; }
      }
      await new Promise((r) => setTimeout(r, delay));
      delay = Math.min(delay * 2, 60_000);
    }
    return { name: t.name, ok: false, redeployed, last };
  }));
  const ok = state.every((s) => s.ok);
  out({ ok, services: state }, ok);
} else {
  out({ ok: false, error: "usage: hosting.ts check [--record] | warm [--redeploy]" }, false);
}
