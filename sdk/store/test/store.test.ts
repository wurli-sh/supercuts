// Runs the same suite on PGlite (always) and on server Postgres when TEST_DATABASE_URL is set (Docker postgres:16).
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { createStore, migrate, migrateHosted, newStateKey, openDb, openPg, setRolePassword, StateCipher, Store } from "../src/index.ts";

const PG = process.env.TEST_DATABASE_URL;
const key = newStateKey();
const dirs: string[] = [];
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const engines: [string, () => Promise<{ store: Store; reopen?: () => Promise<Store> }>][] = [
  ["pglite", async () => {
    const dir = mkdtempSync(join(tmpdir(), "sc-store-"));
    dirs.push(dir);
    const store = await createStore({ pgliteDir: dir, schema: "local", agentId: "a1", stateKey: key });
    return { store, reopen: () => createStore({ pgliteDir: dir, schema: "local", agentId: "a1", stateKey: key }) };
  }],
];
if (PG) engines.push(["pg", async () => {
  const db = await openPg(PG);
  await db.query("drop schema if exists local cascade");
  await db.close();
  return { store: await createStore({ databaseUrl: PG, schema: "local", agentId: "a1", stateKey: key }) };
}]);

describe.each(engines)("store on %s", (_name, make) => {
  it("migrates up from empty, idempotently, and round-trips everything", async () => {
    const { store, reopen } = await make();
    expect(await migrate(store.db, "local")).toEqual([]);

    // encryption round trip + bigint
    await store.insertDeal({ dealId: "d1", role: "buyer", state: "draft", counterparty: "0xabc", terms: { amount: 37_000_000n, big: 2n ** 200n } });
    const d = await store.getDeal("d1");
    expect(d?.terms).toEqual({ amount: 37_000_000n, big: 2n ** 200n });
    await store.updateDeal("d1", { state: "agreed", commitment: "123", reason: "x" });
    expect((await store.getDeal("d1"))?.state).toBe("agreed");
    expect((await store.listDeals("agreed")).length).toBe(1);

    // bytea round trip through the transcript body
    await store.appendEnvelope("d1", 1, "out", { v: 1 }, { type: "offer", amount: 40n }, "h1", "0x00");
    expect((await store.listTranscript("d1"))[0].body).toEqual({ type: "offer", amount: 40n });

    // journal idempotency
    const a = await store.journal("op1", "transfer", "d1", { proof: [1n] });
    const b = await store.journal("op1", "transfer", "d1", { proof: [2n] });
    expect(b.payload).toEqual(a.payload);
    await store.updateOp("op1", { state: "submitted", txHash: "0xdead", result: { k: 1 } });
    expect((await store.listOps(["submitted"]))[0].txHash).toBe("0xdead");

    // concurrent claim of one op: exactly one wins
    await store.journal("op2", "claim", null, {});
    const claims = await Promise.all(Array.from({ length: 6 }, () => store.claimOp("op2")));
    expect(claims.filter(Boolean).length).toBe(1);

    // notes + reservation
    await store.insertNote({ commitment: "c1", kind: "own", status: "spendable", opening: { amount: 50n } });
    const res = await Promise.all([store.reserveNote("c1", "opA"), store.reserveNote("c1", "opB")]);
    expect(res.filter(Boolean).length).toBe(1);
    expect((await store.listNotes(["reserved"]))[0].opening).toEqual({ amount: 50n });

    // tags, secrets, nonces, leaves, replies, hsp payments
    expect(await store.insertTags([{ index: 0, tag: "t0" }, { index: 1, tag: "t1" }])).toBe(2);
    expect(await store.assignTag("d1")).toEqual({ index: 0, tag: "t0" });
    expect(await store.assignTag("d1")).toEqual({ index: 0, tag: "t0" });
    expect(await store.countUnusedTags()).toBe(1);
    await store.insertSecret("nova", 0, 99n);
    expect(await store.getSecret("nova", 0)).toBe(99n);
    expect(await store.useNonce("n1", new Date(Date.now() + 60_000))).toBe(true);
    expect(await store.useNonce("n1", new Date(Date.now() + 60_000))).toBe(false);
    await store.insertLeaf({ pool: "0xP", leafIndex: 0, commitment: "c", root: "r", blockNumber: 2n ** 40n, blockHash: "0xh" });
    expect((await store.listLeaves("0xp"))[0].blockNumber).toBe(2n ** 40n);
    expect(await store.deleteLeavesFrom("0xp", 0)).toBe(1);
    await store.putReply("tok", "d1", null);
    await store.putReply("tok", "d1", { v: 1 });
    expect((await store.getReply("tok"))?.envelope).toEqual({ v: 1 });
    await store.upsertHspPayment({ flowId: "f", opRef: "o", payTo: "0x1", amount: 5n, status: "payment-required" });
    await store.upsertHspPayment({ flowId: "f", opRef: "o", payTo: "0x1", amount: 5n, status: "payment-safe", txHash: "0xt" });
    expect((await store.listHspPayments())[0].status_trail).toEqual(["payment-required", "payment-safe"]);

    // agents scoped
    const other = store.forAgent("a2");
    expect(await other.getDeal("d1")).toBeNull();

    if (reopen) {
      await store.db.close();
      const again = await reopen();
      expect((await again.getDeal("d1"))?.terms).toEqual({ amount: 37_000_000n, big: 2n ** 200n });
      await again.db.close();
    } else await store.db.close();
  });
});

describe("cipher", () => {
  it("rejects AAD mismatch and tampering", () => {
    const c = new StateCipher(key);
    const s = c.sealJson({ a: 1 }, StateCipher.aad("notes", "a1", "c1"));
    expect(c.openJson(s, StateCipher.aad("notes", "a1", "c1"))).toEqual({ a: 1 });
    expect(() => c.openJson(s, StateCipher.aad("notes", "a2", "c1"))).toThrow();
    s[30] ^= 1;
    expect(() => c.openJson(s, StateCipher.aad("notes", "a1", "c1"))).toThrow();
    expect(() => new StateCipher("00")).toThrow();
  });
  it("spend secrets are refused outside the local schema", async () => {
    const db = await openDb({});
    await migrate(db, "sellers");
    const s = new Store(db, "sellers", "x", key);
    await expect(s.insertSecret("h", 0, 1n)).rejects.toThrow(/local/);
    const tables = await db.query(`select table_name from information_schema.tables where table_schema = 'sellers'`);
    expect(tables.map((t) => t.table_name)).not.toContain("spend_secrets");
    await db.close();
  });
});

describe.skipIf(!PG)("role isolation (Docker postgres)", () => {
  it("each service role reads only its own schema", async () => {
    const admin = await openPg(PG!);
    await admin.query("drop schema if exists relayer cascade");
    await admin.query("drop schema if exists sellers cascade");
    await migrateHosted(admin);
    const pw = "test_password_0123456789";
    await setRolePassword(admin, "supercuts_relayer", pw);
    await setRolePassword(admin, "supercuts_sellers", pw);
    const url = (role: string) => PG!.replace(/\/\/[^@]+@/, `//${role}:${pw}@`);
    const rel = await openPg(url("supercuts_relayer"));
    const sel = await openPg(url("supercuts_sellers"));
    await expect(rel.query("select * from sellers.deals")).rejects.toThrow(/permission denied/);
    await expect(sel.query("select * from relayer.operations")).rejects.toThrow(/permission denied/);
    await expect(rel.query("select count(*) from relayer.operations")).resolves.toBeTruthy();
    await expect(sel.query("select count(*) from sellers.deals")).resolves.toBeTruthy();
    await Promise.all([rel.close(), sel.close(), admin.close()]);
  });
});
