// Sellers service (P2.7b): hosts several demo seller agents on /s/:handle/..., each with its own keys, passport and
// agent_id-scoped rows. Sells, never spends (D-29): no spend secrets, no prover.
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { isAddressEqual, recoverMessageAddress, type Address, type Hex } from "viem";
import { a2aServer } from "@supercuts-seoul/transport";
import { bodyDigest, ownerMessage, type SellerCoordinator } from "@supercuts-seoul/coordinator";

const ownerHeader = z.object({ handle: z.string(), action: z.string(), nonce: z.string().min(8).max(64), expiresAt: z.number().int(), bodySha256: z.string().regex(/^[0-9a-f]{64}$/), signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/) });

export function createSellersApp(sellers: Map<string, SellerCoordinator>, opts: { health?: () => Promise<Record<string, unknown>>; perMinute?: number } = {}): Hono {
  const app = new Hono();
  app.use("*", bodyLimit({ maxSize: 256 * 1024, onError: (ctx) => ctx.json({ error: "body too large" }, 413) }));
  const hits = new Map<string, { n: number; reset: number }>();
  const perMinute = opts.perMinute ?? 120;
  app.use("*", async (ctx, next) => {
    if (ctx.req.method === "POST") {
      const key = ctx.req.header("x-forwarded-for")?.split(",").map((x) => x.trim()).filter(Boolean).at(-1) ?? "local";
      const now = Date.now();
      if (hits.size > 50_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
      const h = hits.get(key);
      if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + 60_000 });
      else if (++h.n > perMinute) return ctx.json({ error: "rate limited" }, 429);
    }
    await next();
  });
  app.onError((err, ctx) => ctx.json({ error: err instanceof z.ZodError ? "invalid request" : err.message.split("\n")[0].slice(0, 200) }, 400));

  /** Owner auth: EIP-191 by the passport's owner address (not the agent wallet), unexpired, nonce unused. */
  async function checkOwner(s: SellerCoordinator, handle: string, action: string, raw: string | undefined, body = ""): Promise<string | null> {
    if (!raw) return "owner signature required";
    const h = ownerHeader.parse(JSON.parse(Buffer.from(raw, "base64url").toString("utf8")));
    if (h.handle !== handle || h.action !== action) return "challenge is for another handle or action";
    if (h.bodySha256 !== bodyDigest(body)) return "challenge does not cover this request body";
    const now = Math.floor(Date.now() / 1000);
    if (h.expiresAt < now || h.expiresAt > now + 600) return "challenge expired";
    const who = await recoverMessageAddress({ message: ownerMessage(h), signature: h.signature as Hex });
    const p = await s.ctx.passport(s.ctx.wallet);
    if (!p || !isAddressEqual(who, p.owner as Address)) return "not signed by the passport owner";
    if (!(await s.ctx.store.useNonce(`owner:${h.nonce}`, new Date(h.expiresAt * 1000)))) return "replayed challenge";
    return null;
  }

  app.get("/health", async (ctx) => {
    const out: Record<string, unknown> = { ok: true, service: "sellers", sellers: [] as unknown[] };
    try {
      for (const s of sellers.values()) (out.sellers as unknown[]).push(await s.health());
      Object.assign(out, await opts.health?.());
    } catch {
      out.ok = false;
      out.error = "dependency check failed";
    }
    return ctx.json(out, out.ok ? 200 : 503);
  });
  app.post("/s/:handle/owner/tags", async (ctx) => {
    const s = sellers.get(ctx.req.param("handle"));
    if (!s) return ctx.json({ error: "unknown seller" }, 404);
    const raw = await ctx.req.text();
    const err = await checkOwner(s, s.handle, "tags", ctx.req.header("x-supercuts-owner"), raw);
    if (err) return ctx.json({ error: err }, 401);
    const { tags } = z.object({ tags: z.array(z.object({ index: z.number().int().min(0), tag: z.string().regex(/^\d{1,78}$/) })).max(1000) }).parse(JSON.parse(raw));
    return ctx.json(await s.addTags(tags));
  });
  app.get("/s/:handle/owner/notes", async (ctx) => {
    const s = sellers.get(ctx.req.param("handle"));
    if (!s) return ctx.json({ error: "unknown seller" }, 404);
    const err = await checkOwner(s, s.handle, "notes", ctx.req.header("x-supercuts-owner"));
    if (err) return ctx.json({ error: err }, 401);
    return ctx.json({ notes: await s.receivedNotes() });
  });
  app.all("/s/:handle/*", async (ctx) => {
    const handle = ctx.req.param("handle");
    const s = sellers.get(handle);
    if (!s) return ctx.json({ error: "unknown seller" }, 404);
    const path = new URL(ctx.req.url).pathname.slice(`/s/${handle}`.length);
    const body = ctx.req.method === "POST" ? await ctx.req.json().catch(() => undefined) : undefined;
    const r = await a2aServer(s, { method: ctx.req.method, path, body });
    return ctx.json(r.json as object, r.status as 200);
  });
  return app;
}
