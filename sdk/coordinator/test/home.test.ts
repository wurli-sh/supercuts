// Agent home (`supercuts init`): file modes, idempotent init, key and state-key handling, opening an agent on PGlite.
import { chmodSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, describe, expect, it } from "vitest";
import { initHome, notePub, openAgent, readConfig, readKeys, stateKey, hex } from "../src/home.ts";

const dirs: string[] = [];
const fresh = () => { const d = mkdtempSync(join(tmpdir(), "sc-home-")); dirs.push(d); return join(d, "agent"); };
afterAll(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));
const savedKey = process.env.SUPERCUTS_STATE_KEY;
afterEach(() => { if (savedKey === undefined) delete process.env.SUPERCUTS_STATE_KEY; else process.env.SUPERCUTS_STATE_KEY = savedKey; });

const cfg = { role: "buyer" as const, handle: "alice", network: "local", relayerUrl: "http://127.0.0.1:1" };
const mode = (p: string) => statSync(p).mode & 0o777;

describe("agent home", () => {
  it("creates owner-only folders and key files, and is idempotent", () => {
    const home = fresh();
    const first = initHome(home, cfg);
    expect(first.created).toBe(true);
    expect(first.wallet).toMatch(/^0x[0-9a-fA-F]{40}$/);
    expect(mode(home)).toBe(0o700);
    expect(mode(join(home, "keys"))).toBe(0o700);
    expect(mode(join(home, "keys/agent.json"))).toBe(0o600);
    expect(mode(join(home, ".env"))).toBe(0o600);
    expect(readConfig(home)).toEqual(cfg);

    const again = initHome(home, { ...cfg, handle: "alice2" });
    expect(again.created).toBe(false);
    expect(again.wallet).toBe(first.wallet);
    expect(again.transportKey).toBe(first.transportKey);
    expect(readConfig(home).handle).toBe("alice2");
  });

  it("refuses a key file readable by group or others", () => {
    const home = fresh();
    initHome(home, cfg);
    chmodSync(join(home, "keys/agent.json"), 0o644);
    expect(() => readKeys(home)).toThrow(/must be 0600/);
  });

  it("reads the state key from the environment first, then from <home>/.env", () => {
    const home = fresh();
    initHome(home, cfg);
    delete process.env.SUPERCUTS_STATE_KEY;
    const fromFile = stateKey(home);
    expect(fromFile).toMatch(/^[0-9a-fA-F]{64}$/);
    expect(readFileSync(join(home, ".env"), "utf8")).toContain(fromFile);
    process.env.SUPERCUTS_STATE_KEY = "ab".repeat(32);
    expect(stateKey(home)).toBe("ab".repeat(32));
  });

  it("fails clearly when the state key is missing", () => {
    const home = fresh();
    initHome(home, cfg);
    delete process.env.SUPERCUTS_STATE_KEY;
    writeFileSync(join(home, ".env"), "OTHER=1\n", { mode: 0o600 });
    expect(() => stateKey(home)).toThrow(/SUPERCUTS_STATE_KEY missing/);
  });

  it("opens an agent on PGlite with an explicit deployment file and records itself", async () => {
    const home = fresh();
    const deploymentFile = join(home, "..", "deployment.json");
    writeFileSync(deploymentFile, JSON.stringify({ network: "local", chainId: 31337, pool: "0x5FC8d32690cc91D4c39d9d3abcBD16989F875707" }));
    initHome(home, { ...cfg, deploymentFile });
    delete process.env.SUPERCUTS_STATE_KEY;
    const a = await openAgent(home);
    try {
      expect(a.adapter).toBe("pglite");
      expect(a.deployment.pool).toBe("0x5FC8d32690cc91D4c39d9d3abcBD16989F875707");
      expect(a.keys.wallet.address).toBe(readKeys(home).wallet.address);
      const rows = await a.store.db.query<{ role: string }>("select role from local.agents");
      expect(rows.map((r) => r.role)).toContain("buyer");
      expect(notePub(a.keys)).toHaveLength(2);
      expect(hex(new Uint8Array([1, 255]))).toBe("0x01ff");
    } finally {
      await a.store.db.close();
    }
  });
});
