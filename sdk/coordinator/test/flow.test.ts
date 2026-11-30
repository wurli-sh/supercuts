// Integration: anvil + relayer + sellers + HSP emulator, real proofs. Covers prefund, negotiation, shielded and
// public settlement, inline funding, owner approval, refusal, owner withdraw, disclosure, tamper and crash recovery.
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { newTransportKeys, type Envelope } from "@supercuts-seoul/transport";
import { syncTree } from "@supercuts-seoul/evm";
import { BuyerCoordinator, Ctx, discloseDeal, ownerWithdraw, verifyDisclosure, wallet } from "../src/index.ts";
import { BUYER_POLICY, provisionTags, startLocalnet, U, type Localnet } from "../../../scripts/lib/localnet.ts";
import { HttpRelayer } from "../src/relayer-api.ts";

let ln: Localnet;
beforeAll(async () => {
  ln = await startLocalnet();
  await provisionTags(ln, "nova", 10);
  await provisionTags(ln, "pixel", 10);
}, 180_000);
afterAll(async () => ln?.stop());

describe("deal flows", () => {
  it("prefund 50 -> offer 40 -> counter 37 -> accept -> shielded settle -> delivery -> owner withdraw 10,10,10,5 -> disclosure", async () => {
    const { coord, ctx } = await ln.buyer("alice", BUYER_POLICY, { mint: U("60") });
    const f = await coord.ctx.store.listNotes(["spendable"]);
    expect(f.length).toBe(0);
    const { prefund } = await import("../src/funding.ts");
    const fund = await prefund(ctx, U("50"));
    expect(fund.rail).toBe("hsp");
    expect(await wallet(ctx).balance()).toBe(U("50"));
    expect((await ctx.store.listHspPayments())[0].status).toBe("payment-safe");

    const { dealId, services } = await coord.openNegotiation("nova");
    expect(services.map((s) => s.id)).toContain("market-brief");
    let st = await coord.proposeOffer(dealId, { serviceId: "market-brief", amount: U("40") });
    expect(st.last).toMatchObject({ from: "seller", type: "counter", amount: U("37").toString() });
    st = await coord.acceptOffer(dealId);
    expect(st.state).toBe("agreed");
    st = await coord.settleDeal(dealId);
    expect(st.state).toBe("delivered");
    expect((st.delivery as { kind: string }).kind).toBe("market-brief");
    expect(await wallet(ctx).balance()).toBe(U("13"));

    const novaKeys = ln.sellerKeys.get("nova")!;
    const payout = privateKeyToAccount(generatePrivateKey()).address;
    const w = await ownerWithdraw({
      store: ln.ownerStore, net: ln.net, deployment: ln.d, pub: ln.pub, relayer: new HttpRelayer(ln.relayerUrl), prover: ln.prover, owner: ln.sellerOwner,
      sellerUrl: `${ln.sellersUrl}/s/nova`, handle: "nova", sellerWallet: novaKeys.wallet.address, sellerNoteKey: (await coord.getPassport("nova")).noteKey, pollMs: 200, chainingBlocks: 1,
    }, { recipient: payout, minPiece: U("5") });
    expect(w.rounds.map((r) => r.amount)).toEqual(["10", "10", "10", "5"].map((x) => U(x).toString()));
    expect(w.remainderPrivate).toBe(U("2"));
    expect(await ctx.contracts.balanceOf(payout)).toBe(U("35"));
    await expect(ownerWithdraw({
      store: ln.ownerStore, net: ln.net, deployment: ln.d, pub: ln.pub, relayer: new HttpRelayer(ln.relayerUrl), prover: ln.prover, owner: ln.sellerOwner,
      sellerUrl: `${ln.sellersUrl}/s/nova`, handle: "nova", sellerWallet: novaKeys.wallet.address, sellerNoteKey: [0n, 0n],
    }, { recipient: novaKeys.wallet.address, minPiece: U("5") })).rejects.toThrow(/payout/);

    // disclosure to an auditor; anvil has no finality lag to wait for, so finality is checked separately in e2e
    const auditor = newTransportKeys();
    const pkg = await discloseDeal(ctx.store, dealId, auditor.publicKey, ln.net.chainId);
    const rep = await verifyDisclosure(pkg, auditor, ln.pub, ln.d, { finalized: false });
    expect(rep).toMatchObject({ ok: true, amount: U("37").toString(), mode: "shielded" });
    // tamper: a modified transcript fails
    const { openFromKey, sealToKey } = await import("@supercuts-seoul/transport");
    const inner = openFromKey<{ transcript: Envelope[] }>(auditor, pkg);
    inner.transcript[0] = { ...inner.transcript[0], seq: 9 };
    const bad = await verifyDisclosure({ v: 1, ...sealToKey(auditor.publicKey, inner) }, auditor, ln.pub, ln.d, { finalized: false });
    expect(bad.ok).toBe(false);
  }, 240_000);

  it("fallback inline funding (3.7 -> deposit 5), public deal of 3, ghost refusal, over-limit approval", async () => {
    const { coord, ctx } = await ln.buyer("bob", BUYER_POLICY, { mint: U("70") });
    const d1 = (await coord.openNegotiation("pixel")).dealId;
    await coord.proposeOffer(d1, { serviceId: "logo-pack", amount: U("3.7") });
    expect((await coord.status(d1)).state).toBe("agreed");
    const s1 = await coord.settleDeal(d1);
    expect(s1.state).toBe("delivered");
    expect(s1.settlement?.inlineFunding).toBe(true);
    expect(await wallet(ctx).balance()).toBe(U("1.3"));

    const d2 = (await coord.openNegotiation("pixel")).dealId;
    const s2a = await coord.proposeOffer(d2, { serviceId: "icon", amount: U("3"), mode: "public" });
    expect(s2a.state).toBe("agreed");
    expect(s2a.mode).toBe("public");
    const s2 = await coord.settleDeal(d2);
    expect(s2.state).toBe("delivered");
    expect(s2.settlement?.kind).toBe("hsp");
    const auditor = newTransportKeys();
    expect(await verifyDisclosure(await discloseDeal(ctx.store, d2, auditor.publicKey, 31337), auditor, ln.pub, ln.d, { finalized: false })).toMatchObject({ ok: true, mode: "public" });

    // a paid public deal's transaction cannot buy a second delivery
    const dx = (await coord.openNegotiation("pixel")).dealId;
    expect((await coord.proposeOffer(dx, { serviceId: "icon", amount: U("3"), mode: "public" })).state).toBe("agreed");
    const row = (await ctx.store.getDeal(dx))!;
    await ctx.store.updateDeal(dx, { state: "paid", terms: { ...row.terms, settlement: s2.settlement } });
    await expect(coord.settleDeal(dx)).rejects.toThrow(/already used|payment predates/);

    const d3 = (await coord.openNegotiation("ghost")).dealId;
    const s3 = await coord.proposeOffer(d3, { serviceId: "anything", amount: U("1") });
    expect(s3).toMatchObject({ state: "rejected", reason: "counterparty-tier" });

    const d4 = (await coord.openNegotiation("nova")).dealId;
    await coord.proposeOffer(d4, { serviceId: "deep-dive", amount: U("40") });
    const s4 = await coord.acceptOffer(d4);
    expect(s4.state).toBe("needs-owner-approval");
    expect((await coord.approvePayment(d4)).state).toBe("agreed");
    expect((await coord.settleDeal(d4)).state).toBe("delivered");
  }, 300_000);

  it("crash after journal and after broadcast both recover to a single settlement", async () => {
    for (const point of ["after-reserve:transfer", "after-journal:transfer", "after-broadcast:transfer"]) {
      const crashing = await ln.buyer(`carol${point.length}${point[6]}`, BUYER_POLICY, { mint: U("60"), crashAt: (p) => { if (p === point) throw new Error(`crash at ${p}`); } });
      const { prefund } = await import("../src/funding.ts");
      await prefund(new Ctx({ ...crashing.ctx.d, crashAt: undefined }), U("50"));
      const dealId = (await crashing.coord.openNegotiation("nova")).dealId;
      await crashing.coord.proposeOffer(dealId, { serviceId: "market-brief", amount: U("40") });
      await crashing.coord.acceptOffer(dealId);
      await expect(crashing.coord.settleDeal(dealId)).rejects.toThrow(/crash/);
      const fresh = new BuyerCoordinator(new Ctx({ ...crashing.ctx.d, crashAt: undefined }));
      if (point === "after-reserve:transfer") await fresh.settleDeal(dealId); // no op yet: retry reuses the reserved note
      else expect((await fresh.recover()).resumed).toContain(`transfer:${dealId}`);
      expect((await fresh.status(dealId)).state).toBe("delivered");
      expect(await wallet(fresh.ctx).balance()).toBe(U("13"));
      expect((await fresh.ctx.store.listOps()).length).toBe(0);
      await syncTree(fresh.ctx.store, fresh.ctx.contracts);
    }
  }, 300_000);
});
