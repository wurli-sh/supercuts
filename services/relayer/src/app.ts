// Relayer (P2.7): submits every on-chain transaction for agents (D-26) and is trusted for liveness only (D-20).
// /relay/claim, /relay/transfer, /relay/withdraw are identity-free (D-27): no signature, no wallet, nothing stored
// but a per-IP rate-limit counter, and request bodies are never logged.
import { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { z } from "zod";
import { getAddress, isAddressEqual, keccak256, toHex, decodeEventLog, recoverMessageAddress, type Address, type Hex, type LocalAccount } from "viem";
import { isFixedAmount, MAX_HSP_FEE, toJson } from "@supercuts-seoul/core";
import { Contracts, erc20Abi, splitSignature, supercutsPassportAbi, supercutsShieldedPoolAbi, walletClient, type Deployment, type NetworkConfig, type Public } from "@supercuts-seoul/evm";
import type { Store } from "@supercuts-seoul/store";

const dec = z.string().regex(/^\d{1,78}$/);
const hex32 = z.string().regex(/^0x[0-9a-fA-F]{64}$/);
const addr = z.string().regex(/^0x[0-9a-fA-F]{40}$/);
const proofSchema = z.object({ a: z.array(dec).length(2), b: z.array(z.array(dec).length(2)).length(2), c: z.array(dec).length(2), input: z.array(dec).min(6).max(11) });
const eip3009Schema = z.object({
  authorization: z.object({ from: addr, to: addr, value: dec, validAfter: dec, validBefore: dec, nonce: hex32 }),
  signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/),
  target: z.discriminatedUnion("kind", [
    z.object({ kind: z.literal("vault"), commitment: dec, amount: dec }),
    z.object({ kind: z.literal("seller"), handle: z.string().min(3).max(32) }),
  ]),
});
const signed = <T extends z.ZodType>(payload: T) => z.object({ payload, signer: addr, signature: z.string().regex(/^0x[0-9a-fA-F]{130}$/), expiresAt: z.number().int(), nonce: z.string().min(8).max(64) });
const registerSchema = signed(z.object({
  owner: addr, handle: z.string().regex(/^[a-z0-9.-]{3,32}$/), wallet: addr, transportKey: hex32, noteKeyX: dec, noteKeyY: dec, endpoint: z.string().max(200),
  policy: z.object({ perDealLimit: dec, dailyLimit: dec, minCounterpartyTier: z.number().int().min(0).max(2), shieldedAbove: dec, allowPublic: z.boolean() }),
}));
const publicSettlementSchema = signed(z.object({ kind: z.enum(["hsp", "eip3009"]), txHash: hex32, paymentRequestId: z.string().max(128).optional(), dealCommitment: dec, amount: dec, buyer: addr }));

export interface RelayerOptions {
  store: Store; // schema relayer
  net: NetworkConfig; deployment: Deployment; pub: Public; account: LocalAccount;
  rateLimit?: { perMinute: number };
  hspPassthrough?: boolean;
  log?: (e: string, d?: Record<string, unknown>) => void;
}

export function createRelayerApp(o: RelayerOptions): Hono {
  const app = new Hono();
  const c = new Contracts(o.pub, o.deployment);
  const wallet = walletClient(o.net, o.account);
  const hits = new Map<string, { n: number; reset: number }>();
  const perMinute = o.rateLimit?.perMinute ?? 60;
  // one submission at a time keeps the relayer's nonce sequence simple
  let queue: Promise<unknown> = Promise.resolve();
  const serial = <T>(fn: () => Promise<T>): Promise<T> => { const n = queue.then(fn, fn); queue = n.catch(() => {}); return n; };

  // The rightmost X-Forwarded-For entry is the one the hosting proxy appended; leftmost entries are client-controlled.
  const ip = (hdr: (k: string) => string | undefined) => hdr("x-forwarded-for")?.split(",").map((x) => x.trim()).filter(Boolean).at(-1) ?? hdr("x-real-ip") ?? "local";
  app.use("*", bodyLimit({ maxSize: 64 * 1024, onError: (ctx) => ctx.json({ error: "body too large" }, 413) }));
  app.use("*", async (ctx, next) => {
    if (ctx.req.method === "POST") {
      const now = Date.now();
      const key = ip((k) => ctx.req.header(k));
      if (hits.size > 50_000) for (const [k, v] of hits) if (v.reset < now) hits.delete(k);
      const h = hits.get(key);
      if (!h || h.reset < now) hits.set(key, { n: 1, reset: now + 60_000 });
      else if (++h.n > perMinute) return ctx.json({ error: "rate limited" }, 429);
    }
    await next();
  });
  app.onError((err, ctx) => {
    o.log?.("relayer-error", { path: ctx.req.path, error: err.message.slice(0, 200) }); // never the body
    return ctx.json({ error: err instanceof z.ZodError ? "invalid request" : err.message.split("\n")[0].slice(0, 200) }, 400);
  });

  const proofArgs = (p: z.infer<typeof proofSchema>) => [
    [BigInt(p.a[0]), BigInt(p.a[1])], [[BigInt(p.b[0][0]), BigInt(p.b[0][1])], [BigInt(p.b[1][0]), BigInt(p.b[1][1])]], [BigInt(p.c[0]), BigInt(p.c[1])], p.input.map(BigInt),
  ] as const;
  // input[5] is the note commitment (claim), deal nullifier (transfer) or note nullifier (withdraw): one tx per key
  // stays in flight until mined, so resubmitting a valid proof within a block cannot burn relayer gas on reverts
  const inflight = new Map<string, Hex>();
  /** Simulate first (an invalid proof costs nothing), then submit. */
  async function submit(fn: "claimDeposit" | "transferPrivate" | "withdraw", p: z.infer<typeof proofSchema>) {
    const key = `${fn}:${p.input[5]}`;
    const pending = inflight.get(key);
    if (pending) return pending;
    const args = proofArgs(p) as never;
    const hash = await serial(async () => {
      const { request } = await o.pub.simulateContract({ account: o.account, address: o.deployment.pool, abi: supercutsShieldedPoolAbi, functionName: fn, args });
      return wallet.writeContract(request as never);
    });
    inflight.set(key, hash);
    o.pub.waitForTransactionReceipt({ hash, timeout: 300_000 }).catch(() => {}).finally(() => inflight.delete(key));
    return hash;
  }
  const revertReason = (e: unknown) => { const m = (e as { shortMessage?: string; message?: string }); return (m.shortMessage ?? m.message ?? "reverted").split("\n")[0]; };

  app.get("/health", async (ctx) => {
    const out: Record<string, unknown> = { ok: true, service: "relayer", network: o.net.name, chainId: o.net.chainId, relayer: o.account.address };
    try { await o.store.q("select 1"); out.db = "ok"; } catch { out.db = "down"; out.ok = false; }
    try { out.block = Number(await o.pub.getBlockNumber()); out.rpc = "ok"; } catch { out.rpc = "down"; out.ok = false; }
    out.hspPassthrough = Boolean(o.hspPassthrough);
    return ctx.json(out, out.ok ? 200 : 503);
  });

  app.post("/relay/claim", async (ctx) => {
    const { proof } = z.object({ proof: proofSchema }).parse(await ctx.req.json());
    if (proof.input.length !== 6) return ctx.json({ error: "claim takes 6 public inputs" }, 400);
    const amount = BigInt(proof.input[4]);
    if (!isFixedAmount(amount)) return ctx.json({ error: "deposit amount is not a fixed amount" }, 400);
    const vault = await c.depositAddress(BigInt(proof.input[5]), amount);
    const balance = await c.balanceOf(vault);
    if (balance < amount) return ctx.json({ error: "underfunded", vault, balance: balance.toString() }, 409);
    try { return ctx.json({ txHash: await submit("claimDeposit", proof) }); } catch (e) { return ctx.json({ error: revertReason(e) }, 400); }
  });
  app.post("/relay/transfer", async (ctx) => {
    const { proof } = z.object({ proof: proofSchema }).parse(await ctx.req.json());
    if (proof.input.length !== 11) return ctx.json({ error: "transfer takes 11 public inputs" }, 400);
    try { return ctx.json({ txHash: await submit("transferPrivate", proof) }); } catch (e) { return ctx.json({ error: revertReason(e) }, 400); }
  });
  app.post("/relay/withdraw", async (ctx) => {
    const { proof } = z.object({ proof: proofSchema }).parse(await ctx.req.json());
    if (proof.input.length !== 9) return ctx.json({ error: "withdraw takes 9 public inputs" }, 400);
    if (!isFixedAmount(BigInt(proof.input[7]))) return ctx.json({ error: "withdraw amount is not a fixed amount" }, 400);
    try { return ctx.json({ txHash: await submit("withdraw", proof) }); } catch (e) { return ctx.json({ error: revertReason(e) }, 400); }
  });

  // identity-bound: the payer is named (the funding transfer is public on chain anyway)
  app.post("/relay/eip3009", async (ctx) => {
    const r = eip3009Schema.parse(await ctx.req.json());
    const a = r.authorization;
    const value = BigInt(a.value);
    if (!(await passportOf(a.from as Address))) return ctx.json({ error: "payer has no passport" }, 403);
    let expectedTo: Address;
    if (r.target.kind === "vault") {
      if (!isFixedAmount(value) || BigInt(r.target.amount) !== value) return ctx.json({ error: "value is not a fixed amount" }, 400);
      expectedTo = await c.depositAddress(BigInt(r.target.commitment), value);
    } else {
      const sellerWallet = await c.resolve(r.target.handle);
      const p = await passportOf(sellerWallet);
      if (!p) return ctx.json({ error: "unknown seller" }, 404);
      expectedTo = sellerWallet;
    }
    if (!isAddressEqual(a.to as Address, expectedTo)) return ctx.json({ error: "authorization pays the wrong address" }, 400);
    if (BigInt(a.validBefore) <= BigInt(Math.floor(Date.now() / 1000))) return ctx.json({ error: "authorization expired" }, 400);
    const used = await o.pub.readContract({ address: o.deployment.asset, abi: erc20Abi, functionName: "authorizationState", args: [a.from as Address, a.nonce as Hex] }).catch(() => false);
    if (used) return ctx.json({ error: "authorization nonce already used" }, 409);
    const { v, r: rr, s } = splitSignature(r.signature as Hex);
    try {
      const txHash = await serial(async () => {
        const { request } = await o.pub.simulateContract({
          account: o.account, address: o.deployment.asset, abi: erc20Abi, functionName: "transferWithAuthorization",
          args: [a.from as Address, a.to as Address, value, BigInt(a.validAfter), BigInt(a.validBefore), a.nonce as Hex, v, rr, s],
        });
        return wallet.writeContract(request as never);
      });
      await o.store.journal(`eip3009:${txHash}`, "eip3009", null, { target: r.target.kind });
      return ctx.json({ txHash });
    } catch (e) { return ctx.json({ error: revertReason(e) }, 400); }
  });

  const seenNonces = async (nonce: string, exp: number) => o.store.useNonce(nonce, new Date(exp * 1000));
  async function checkSigned(action: string, r: { payload: unknown; signer: string; signature: string; expiresAt: number; nonce: string }) {
    if (r.expiresAt < Math.floor(Date.now() / 1000) || r.expiresAt > Math.floor(Date.now() / 1000) + 3600) throw new Error("request expired");
    // the action carries the chain id: a request signed for one deployment cannot be replayed on another
    const msg = `supercuts/v1/${action}@${o.net.chainId}\n${toJson({ payload: r.payload, expiresAt: r.expiresAt, nonce: r.nonce })}`;
    const who = await recoverMessageAddress({ message: msg, signature: r.signature as Hex });
    if (!isAddressEqual(who, r.signer as Address)) throw new Error("bad signature");
    if (!(await seenNonces(r.nonce, r.expiresAt))) throw new Error("replayed request");
    return who;
  }
  async function passportOf(w: Address) {
    const p = await c.passportOf(w);
    return p.owner === "0x0000000000000000000000000000000000000000" ? null : p;
  }

  // initial passport issuance for gasless agents (D-26): signed by the agent wallet being registered
  app.post("/passports", async (ctx) => {
    const r = registerSchema.parse(await ctx.req.json());
    const who = await checkSigned("register", r);
    const p = r.payload;
    if (!isAddressEqual(who, p.wallet as Address)) return ctx.json({ error: "must be signed by the wallet being registered" }, 403);
    const pol = { perDealLimit: BigInt(p.policy.perDealLimit), dailyLimit: BigInt(p.policy.dailyLimit), minCounterpartyTier: p.policy.minCounterpartyTier, shieldedAbove: BigInt(p.policy.shieldedAbove), allowPublic: p.policy.allowPublic };
    try {
      const txHash = await serial(async () => {
        const { request } = await o.pub.simulateContract({
          account: o.account, address: o.deployment.passport, abi: supercutsPassportAbi, functionName: "registerFor",
          args: [getAddress(p.owner), p.handle, getAddress(p.wallet), p.transportKey as Hex, BigInt(p.noteKeyX), BigInt(p.noteKeyY), p.endpoint, pol],
        });
        return wallet.writeContract(request as never);
      });
      return ctx.json({ txHash });
    } catch (e) { return ctx.json({ error: revertReason(e) }, 400); }
  });

  // public settlement record: verified on chain only, never through HSP (D-32)
  app.post("/public-settlements", async (ctx) => {
    const r = publicSettlementSchema.parse(await ctx.req.json());
    const seller = await checkSigned("public-settlement", r);
    if (!(await passportOf(seller))) return ctx.json({ error: "signer has no passport" }, 403);
    const p = r.payload;
    const receipt = await o.pub.getTransactionReceipt({ hash: p.txHash as Hex }).catch(() => null);
    if (!receipt || receipt.status !== "success") return ctx.json({ error: "payment transaction not found" }, 400);
    let paid = 0n;
    for (const l of receipt.logs) {
      if (!isAddressEqual(l.address, o.deployment.asset)) continue;
      try {
        const ev = decodeEventLog({ abi: erc20Abi, data: l.data, topics: l.topics });
        if (ev.eventName === "Transfer" && isAddressEqual(ev.args.to, seller) && isAddressEqual(ev.args.from, p.buyer as Address)) paid += ev.args.value;
      } catch { /* other events */ }
    }
    const amount = BigInt(p.amount);
    if (paid < amount) return ctx.json({ error: "no payment of the amount to the signer's passport wallet" }, 400);
    if (p.kind === "hsp" && paid > amount + MAX_HSP_FEE) return ctx.json({ error: "payment exceeds amount + MAX_HSP_FEE" }, 400);
    if (p.kind === "hsp" && !p.paymentRequestId) return ctx.json({ error: "hsp needs paymentRequestId" }, 400);
    const paymentRef = p.kind === "hsp" ? keccak256(toHex(p.paymentRequestId!)) : (p.txHash as Hex);
    // one payment settles one deal: refuse a recorded ref, and a tx hash already used under any ref
    const recorded = await o.pub.readContract({ address: o.deployment.passport, abi: supercutsPassportAbi, functionName: "settlementRecorded", args: [paymentRef] });
    if (recorded || (await o.store.getOp(`pubtx:${p.txHash.toLowerCase()}`))) return ctx.json({ error: "payment already recorded" }, 409);
    await o.store.journal(`pubtx:${p.txHash.toLowerCase()}`, "public-settlement", null, { kind: p.kind });
    try {
      const txHash = await serial(async () => {
        const { request } = await o.pub.simulateContract({
          account: o.account, address: o.deployment.passport, abi: supercutsPassportAbi, functionName: "recordPublicSettlement",
          args: [paymentRef, getAddress(p.buyer), seller, amount, BigInt(p.dealCommitment)],
        });
        return wallet.writeContract(request as never);
      });
      return ctx.json({ txHash, paymentRef });
    } catch (e) { return ctx.json({ error: revertReason(e) }, 400); }
  });

  // the optional HSP pass-through (D-32) is not built: off by default, and every HSP call runs from the allowlisted laptop
  app.all("/hsp/*", (ctx) => ctx.json({ error: "not found" }, 404));
  return app;
}
