import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { A2AClient, envelopeHash, sealEnvelope, ZERO_HASH } from "@supercuts-seoul/transport";
import { bodyDigest, ownerHeaders, ownerMessage, notePublicKey } from "@supercuts-seoul/coordinator";
import { BUYER_POLICY, provisionTags, startLocalnet, U, type Localnet } from "../../../scripts/lib/localnet.ts";

let ln: Localnet;
beforeAll(async () => { ln = await startLocalnet(); }, 180_000);
afterAll(async () => ln?.stop());
const url = (h: string) => `${ln.sellersUrl}/s/${h}`;

describe("sellers service", () => {
  it("agent card fields match the passport", async () => {
    const card = await new A2AClient(url("nova")).card();
    const k = ln.sellerKeys.get("nova")!;
    expect(card.wallet).toBe(k.wallet.address);
    expect(card.transportKey).toBe(k.transport.publicKey);
    expect(card.noteKey).toEqual(notePublicKey(k).map(String));
    expect(card.services.map((s) => s.id)).toEqual(["market-brief", "deep-dive"]);
    const health = await (await fetch(`${ln.sellersUrl}/health`)).json() as { ok: boolean; sellers: { handle: string; tagsLow: boolean }[] };
    expect(health.ok).toBe(true);
    expect(health.sellers.find((s) => s.handle === "nova")?.tagsLow).toBe(true);
    expect((await fetch(`${ln.sellersUrl}/s/nobody/.well-known/agent-card.json`)).status).toBe(404);
  });

  it("rejects envelopes from wallets without a passport and replays of an old seq", async () => {
    const nova = ln.sellerKeys.get("nova")!;
    const stranger = privateKeyToAccount(generatePrivateKey());
    const body = { type: "offer", revision: 1, serviceId: "market-brief", amount: "37000000", mode: "shielded", expiry: "9999999999" };
    const e = await sealEnvelope({ wallet: stranger, dealId: "1", seq: 1, prevHash: ZERO_HASH, recipient: nova.wallet.address, recipientTransportKey: nova.transport.publicKey, body });
    expect((await new A2AClient(url("nova")).send(e)).status).toBe(403);

    const { keys } = await ln.buyer("replayer", BUYER_POLICY);
    const e1 = await sealEnvelope({ wallet: keys.wallet, dealId: "2", seq: 1, prevHash: ZERO_HASH, recipient: nova.wallet.address, recipientTransportKey: nova.transport.publicKey, body: { ...body, amount: "40000000" } });
    const r1 = await new A2AClient(url("nova")).send(e1);
    expect(r1.status).toBe(200);
    // the exact same envelope again (a buyer retry) gets the stored reply, not a new one
    const again = await new A2AClient(url("nova")).send(e1);
    expect(again).toEqual(r1);
    const forged = await sealEnvelope({ wallet: keys.wallet, dealId: "2", seq: 3, prevHash: envelopeHash(e1), recipient: nova.wallet.address, recipientTransportKey: nova.transport.publicKey, body });
    expect((await new A2AClient(url("nova")).send(forged)).status).toBe(409);
  });

  it("owner endpoints: owner signature only, unexpired, no replay", async () => {
    const agentWallet = ln.sellerKeys.get("pixel")!.wallet;
    const bad = await fetch(`${url("pixel")}/owner/notes`, { headers: await ownerHeaders(agentWallet, "pixel", "notes") });
    expect(bad.status).toBe(401);
    expect(await bad.text()).toMatch(/owner/);
    const c = { handle: "pixel", action: "notes", nonce: "expired-nonce-1", expiresAt: Math.floor(Date.now() / 1000) - 5, bodySha256: bodyDigest("") };
    const sig = await ln.sellerOwner.signMessage({ message: ownerMessage(c) });
    const expired = await fetch(`${url("pixel")}/owner/notes`, { headers: { "x-supercuts-owner": Buffer.from(JSON.stringify({ ...c, signature: sig })).toString("base64url") } });
    expect(expired.status).toBe(401);
    const h = await ownerHeaders(ln.sellerOwner, "pixel", "notes");
    expect((await fetch(`${url("pixel")}/owner/notes`, { headers: h })).status).toBe(200);
    expect((await fetch(`${url("pixel")}/owner/notes`, { headers: h })).status).toBe(401);
    const wrongAction = await fetch(`${url("pixel")}/owner/tags`, { method: "POST", headers: { ...(await ownerHeaders(ln.sellerOwner, "pixel", "notes")), "content-type": "application/json" }, body: JSON.stringify({ tags: [] }) });
    expect(wrongAction.status).toBe(401);
    // a captured tags header cannot carry a different body
    const signedFor = JSON.stringify({ tags: [] });
    const swapped = await fetch(`${url("pixel")}/owner/tags`, { method: "POST", headers: { ...(await ownerHeaders(ln.sellerOwner, "pixel", "tags", signedFor)), "content-type": "application/json" }, body: JSON.stringify({ tags: [{ index: 999, tag: "1" }] }) });
    expect(await swapped.text()).toMatch(/body/);
  });

  it("refuses shielded deals without unused tags, isolates sellers and never stores a spend secret", async () => {
    const { coord } = await ln.buyer("tagless", BUYER_POLICY, { mint: U("10") });
    const id = (await coord.openNegotiation("pixel")).dealId;
    const st = await coord.proposeOffer(id, { serviceId: "logo-pack", amount: U("3.7") });
    expect(st).toMatchObject({ state: "rejected", reason: "no-spend-tags" });

    const tags = await provisionTags(ln, "nova", 3);
    expect(tags.added).toBe(3);
    const nova = ln.sellersStore.forAgent("nova"), pixel = ln.sellersStore.forAgent("pixel");
    expect(await nova.countUnusedTags()).toBe(3);
    expect(await pixel.countUnusedTags()).toBe(0);
    expect((await pixel.listDeals()).some((d) => d.dealId === "2")).toBe(false);
    expect((await nova.listDeals()).some((d) => d.dealId === "2")).toBe(true);

    // no column of the sellers schema holds any of the owner's spend secrets (text scan of every table)
    const secrets: string[] = [];
    for (let i = 0; i < 3; i++) secrets.push(String(await ln.ownerStore.getSecret("nova", i)));
    const tables = await ln.sellersStore.q<{ table_name: string }>("select table_name from information_schema.tables where table_schema = 'sellers'");
    for (const t of tables) {
      const rows = await ln.sellersStore.q(`select * from sellers.${t.table_name}`);
      const dump = JSON.stringify(rows, (_k, v) => (v instanceof Uint8Array ? Buffer.from(v).toString("hex") : typeof v === "bigint" ? v.toString() : v));
      for (const s of secrets) expect(dump.includes(s)).toBe(false);
    }
  }, 120_000);
});
