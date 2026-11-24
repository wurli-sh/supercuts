// Seller A2A endpoint (D-21), framework-agnostic: GET /.well-known/agent-card.json, POST /a2a (one envelope in,
// one envelope out, or 202 + poll token), GET /a2a/poll/:token. Mounted by services/sellers and `supercuts seller serve`.
import type { Address, Hex } from "viem";
import type { Envelope } from "./envelope.ts";

export interface AgentCard {
  handle: string;
  wallet: Address;
  transportKey: Hex;
  noteKey: [string, string];
  services: { id: string; name: string; description: string; deliverable: string; serviceDigest: Hex; price: string }[];
  modes: ("shielded" | "public")[];
  chainId: number;
  pool: Address;
}
export type A2AResult = { status: 200; envelope: Envelope } | { status: 202; poll: string } | { status: number; error: string };
export interface A2AHandler {
  card(): Promise<AgentCard>;
  receive(e: Envelope): Promise<A2AResult>;
  poll(token: string): Promise<A2AResult>;
}
export interface HttpLike { method: string; path: string; body?: unknown }
export interface HttpReply { status: number; json: unknown }

/** Routes a request relative to the seller's base path. */
export async function a2aServer(h: A2AHandler, req: HttpLike): Promise<HttpReply> {
  try {
    if (req.method === "GET" && req.path === "/.well-known/agent-card.json") return { status: 200, json: await h.card() };
    if (req.method === "POST" && req.path === "/a2a") {
      const r = await h.receive(req.body as Envelope);
      return { status: r.status, json: r };
    }
    const m = /^\/a2a\/poll\/([A-Za-z0-9_-]{8,64})$/.exec(req.path);
    if (req.method === "GET" && m) {
      const r = await h.poll(m[1]);
      return { status: r.status, json: r };
    }
    return { status: 404, json: { error: "not found" } };
  } catch (e) {
    return { status: 400, json: { error: (e as Error).message } };
  }
}

/** Buyer-side HTTP client for a seller endpoint. Retries GET /health-style warm-up on the card. */
export class A2AClient {
  readonly base: string;
  readonly fetchImpl: typeof fetch;
  constructor(base: string, fetchImpl: typeof fetch = fetch) {
    this.base = base.replace(/\/$/, "");
    this.fetchImpl = fetchImpl;
  }
  async card(retries = 5): Promise<AgentCard> {
    for (let i = 0; ; i++) {
      try {
        const r = await this.fetchImpl(`${this.base}/.well-known/agent-card.json`, { signal: AbortSignal.timeout(20_000), redirect: "error" });
        if (r.ok) return (await r.json()) as AgentCard;
        if (r.status < 500 || i >= retries) throw new Error(`agent card: HTTP ${r.status}`);
      } catch (e) {
        if (i >= retries) throw e;
      }
      await new Promise((res) => setTimeout(res, 500 * 2 ** i)); // Render free tier may be asleep (D-7)
    }
  }
  async send(e: Envelope): Promise<A2AResult> {
    const r = await this.fetchImpl(`${this.base}/a2a`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(e), signal: AbortSignal.timeout(60_000), redirect: "error" });
    return (await r.json()) as A2AResult;
  }
  async poll(token: string, opts: { timeoutMs?: number; intervalMs?: number } = {}): Promise<A2AResult> {
    if (!/^[A-Za-z0-9_-]{8,64}$/.test(token)) throw new Error("bad poll token from seller");
    const deadline = Date.now() + (opts.timeoutMs ?? 120_000);
    for (;;) {
      const r = (await (await this.fetchImpl(`${this.base}/a2a/poll/${token}`, { signal: AbortSignal.timeout(20_000), redirect: "error" })).json()) as A2AResult;
      if (r.status !== 202 || Date.now() > deadline) return r;
      await new Promise((res) => setTimeout(res, opts.intervalMs ?? 500));
    }
  }
}
