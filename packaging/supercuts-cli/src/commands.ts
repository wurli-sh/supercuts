// `supercuts` commands as functions (the e2e runners call these directly; main.ts parses argv).
import { existsSync } from "node:fs";
import { join } from "node:path";
import { getAddress, type Address, type Hex } from "viem";
import { formatUnits, parseUnits, type Role } from "@supercuts-seoul/core";
import {
  BuyerCoordinator, discloseDeal, generateTags, initHome, notePub, openAgent, ownerWithdraw, prefund, signRequest, uploadTags, verifyDisclosure,
  type HomeConfig, type Policy, type SealedDisclosure,
} from "@supercuts-seoul/coordinator";
import { artifactsStatus, createProver, defaultArtifactsDir, ensureArtifacts, rapidsnarkUsable } from "@supercuts-seoul/prover";
import { waitFor } from "@supercuts-seoul/evm";
import { mcpCaller } from "@supercuts-seoul/hsp";

export type Out = Record<string, unknown>;

export async function init(home: string, cfg: HomeConfig): Promise<Out> {
  const r = initHome(home, cfg);
  const a = await openAgent(home);
  await a.store.db.close();
  return {
    role: cfg.role, home, wallet: r.wallet, created: r.created, db: a.adapter,
    fund: cfg.role === "auditor" ? undefined : `fund ${r.wallet} with the settlement token only; no gas token needed (D-26)`,
    auditorKey: cfg.role === "auditor" ? r.transportKey : undefined,
  };
}

export async function passportRegister(home: string, p: { handle: string; owner?: Address; endpoint?: string; policy: Policy }): Promise<Out> {
  const a = await openAgent(home);
  try {
    const nk = notePub(a.keys);
    const req = await signRequest(`register@${a.ctx.d.net.chainId}`, a.keys.wallet, {
      owner: p.owner ?? a.keys.wallet.address, handle: p.handle, wallet: a.keys.wallet.address, transportKey: a.keys.transport.publicKey,
      noteKeyX: nk[0], noteKeyY: nk[1], endpoint: p.endpoint ?? "",
      policy: { perDealLimit: p.policy.perDealLimit.toString(), dailyLimit: p.policy.dailyLimit.toString(), minCounterpartyTier: p.policy.minCounterpartyTier, shieldedAbove: p.policy.shieldedAbove.toString(), allowPublic: p.policy.allowPublic },
    });
    const { txHash } = await a.ctx.d.relayer.register(req);
    await waitFor(a.ctx.d.pub, txHash, { blocks: 1 });
    return { handle: p.handle, wallet: a.keys.wallet.address, txHash };
  } finally { await a.store.db.close(); }
}

async function withProver<T>(home: string, fn: (a: Awaited<ReturnType<typeof openAgent>>) => Promise<T>, artifactsUrl?: string): Promise<T> {
  const dir = await ensureArtifacts({ baseUrl: artifactsUrl ?? process.env.SUPERCUTS_ARTIFACTS_URL });
  const a = await openAgent(home, { prover: createProver({ dir, kind: (process.env.SUPERCUTS_PROVER as "snarkjs") ?? "snarkjs", rapidsnarkBin: process.env.RAPIDSNARK_PATH }) });
  try { return await fn(a); } finally { await a.store.db.close(); }
}

export const fund = (home: string, amount: string) => withProver(home, async (a) => {
  const r = await prefund(a.ctx, parseUnits(amount));
  return { amount, rail: r.rail, vault: r.vault, fundingTx: r.fundingTx, claimTx: r.claimTx, flowId: r.flowId };
});
export const recover = (home: string) => withProver(home, async (a) => new BuyerCoordinator(a.ctx).recover());

export async function sellerTagsGenerate(home: string, p: { handle: string; count: number; seller?: string }): Promise<Out> {
  const a = await openAgent(home);
  try {
    const tags = await generateTags(a.store, p.handle, p.count);
    const up = p.seller ? await uploadTags(a.keys.wallet, p.seller, p.handle, tags) : undefined;
    return { generated: tags.length, uploaded: up?.added ?? 0, unusedOnSeller: up?.unused };
  } finally { await a.store.db.close(); }
}

/** Owner home: its wallet is the passport *owner* of the hosted seller; proves locally and relays (D-29). */
export const sellerWithdraw = (home: string, p: { handle: string; seller: string; to: Address; minPiece?: string; delayMs?: [number, number]; chainingBlocks?: number }) => withProver(home, async (a) => {
  const wallet = await a.ctx.contracts.resolve(p.handle);
  const pass = await a.ctx.passport(wallet);
  if (!pass) throw new Error(`no passport for ${p.handle}`);
  if (getAddress(pass.owner) !== a.keys.wallet.address) throw new Error("this home is not the seller's passport owner");
  const r = await ownerWithdraw({
    store: a.store, net: a.ctx.d.net, deployment: a.deployment, pub: a.ctx.d.pub, relayer: a.ctx.d.relayer, prover: a.ctx.prover, owner: a.keys.wallet,
    sellerUrl: p.seller, handle: p.handle, sellerWallet: wallet, sellerNoteKey: pass.noteKey, pollMs: a.cfg.pollMs, chainingBlocks: p.chainingBlocks,
  }, { recipient: p.to, minPiece: parseUnits(p.minPiece ?? "5"), delayMs: p.delayMs });
  return { rounds: r.rounds.map((x) => ({ ...x, amount: formatUnits(BigInt(x.amount)) })), remainderPrivate: formatUnits(r.remainderPrivate) };
});

export async function disclose(home: string, dealId: string, auditorKey: Hex): Promise<Out> {
  const a = await openAgent(home);
  try { return { package: await discloseDeal(a.store, dealId, auditorKey, a.ctx.d.net.chainId) }; } finally { await a.store.db.close(); }
}
export async function verify(home: string, pkg: SealedDisclosure, requireFinalized = true): Promise<Out> {
  const a = await openAgent(home);
  try { return { ...(await verifyDisclosure(pkg, a.keys.transport, a.ctx.d.pub, a.deployment, { finalized: requireFinalized })) }; } finally { await a.store.db.close(); }
}
export async function proofsInstall(p: { baseUrl?: string; withRapidsnark?: boolean }): Promise<Out> {
  const dir = await ensureArtifacts({ baseUrl: p.baseUrl });
  return { dir, status: await artifactsStatus(dir), rapidsnark: p.withRapidsnark ? "use circuits/scripts/setup-rapidsnark.mjs (pinned prebuilt binary)" : undefined };
}

export async function doctor(home: string): Promise<Out> {
  const out: Out = {};
  const a = await openAgent(home);
  try {
    out.role = a.cfg.role;
    out.db = a.adapter;
    try { out.rpc = { ok: true, block: Number(await a.ctx.d.pub.getBlockNumber()) }; } catch (e) { out.rpc = { ok: false, error: (e as Error).message }; }
    try { out.relayer = { ok: true, ...(await a.ctx.d.relayer.health()) }; } catch (e) { out.relayer = { ok: false, error: (e as Error).message }; }
    if (a.cfg.hspUrl) {
      try { const c = await mcpCaller(a.cfg.hspUrl); out.hsp = { ok: true, tools: (await c.listTools()).length }; await c.close(); } catch (e) { out.hsp = { ok: false, error: (e as Error).message }; }
    }
    const dir = defaultArtifactsDir();
    out.artifacts = existsSync(dir) ? await artifactsStatus(dir) : "not installed (supercuts proofs install)";
    out.prover = rapidsnarkUsable(process.env.RAPIDSNARK_PATH) ? "rapidsnark available (opt-in)" : "snarkjs";
    out.passport = (await a.ctx.passport(a.keys.wallet.address)) ? "registered" : "not registered";
    out.home = { keys: existsSync(join(home, "keys", "agent.json")), env: existsSync(join(home, ".env")) };
  } finally { await a.store.db.close(); }
  return out;
}
export const roles: Role[] = ["buyer", "seller", "auditor"];
