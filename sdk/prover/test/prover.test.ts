import { createHash } from "node:crypto";
import { mkdtempSync, rmSync, writeFileSync, existsSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import kat from "../../core/test/fixtures/kat.json" with { type: "json" };
import { createProver, installArtifacts, artifactsStatus, RELEASE } from "../src/index.ts";
import { serveDir } from "./fixture-server.ts";

const release = resolve(import.meta.dirname, "../../../circuits/build/release");
const tmp = mkdtempSync(join(tmpdir(), "sc-prover-"));
afterAll(() => rmSync(tmp, { recursive: true, force: true }));
const sha = (b: Buffer) => createHash("sha256").update(b).digest("hex");

describe("artifact installer", () => {
  const data = Buffer.from("x".repeat(100_000));
  const pins = { "a.bin": { url: "", size: data.length, sha256: sha(data) } };
  it("downloads, then uses the cache without re-downloading", async () => {
    const src = mkdtempSync(join(tmp, "src-"));
    writeFileSync(join(src, "a.bin"), data);
    const s = await serveDir(src);
    const dir = join(tmp, "cache1");
    expect((await installArtifacts({ dir, baseUrl: s.url, assets: pins })).downloaded).toEqual(["a.bin"]);
    expect((await installArtifacts({ dir, baseUrl: s.url, assets: pins })).cached).toEqual(["a.bin"]);
    expect(s.hits.length).toBe(1);
    s.server.close();
  });
  it("resumes an interrupted download with Range", async () => {
    const src = mkdtempSync(join(tmp, "src-"));
    writeFileSync(join(src, "a.bin"), data);
    const s = await serveDir(src, { cutOnce: "a.bin" });
    const dir = join(tmp, "cache2");
    await expect(installArtifacts({ dir, baseUrl: s.url, assets: pins })).rejects.toThrow();
    expect(existsSync(join(dir, "a.bin.part"))).toBe(true);
    // How much of the cut response reached the .part is timing-dependent (an errored web stream drops its queued chunks),
    // so pin it to exactly the first half: the resume below must then ask for the rest with Range and append it.
    writeFileSync(join(dir, "a.bin.part"), data.subarray(0, data.length / 2));
    const r = await installArtifacts({ dir, baseUrl: s.url, assets: pins });
    expect(r.resumed).toEqual(["a.bin"]);
    expect(s.hits[1]).toMatch(/bytes=\d+-/);
    expect(readFileSync(join(dir, "a.bin")).equals(data)).toBe(true);
    s.server.close();
  });
  it("rejects and deletes a corrupted file", async () => {
    const src = mkdtempSync(join(tmp, "src-"));
    const bad = Buffer.from(data);
    bad[500] ^= 1;
    writeFileSync(join(src, "a.bin"), bad);
    const s = await serveDir(src);
    const dir = join(tmp, "cache3");
    await expect(installArtifacts({ dir, baseUrl: s.url, assets: pins })).rejects.toThrow(/does not match/);
    expect(existsSync(join(dir, "a.bin"))).toBe(false);
    expect(existsSync(join(dir, "a.bin.part"))).toBe(false);
    s.server.close();
  });
});

describe.skipIf(!existsSync(release))("proving round trip (snarkjs) with installed release artifacts", () => {
  let dir: string;
  beforeAll(async () => {
    const s = await serveDir(release);
    dir = (await installArtifacts({ dir: join(tmp, "real"), baseUrl: s.url })).dir;
    s.server.close();
  }, 60_000);
  it("installs all release assets and proves + verifies a deposit", async () => {
    expect(Object.values(await artifactsStatus(dir)).every((v) => v === "ok")).toBe(true);
    expect(Object.keys(RELEASE.assets).length).toBe(9);
    const prover = createProver({ dir });
    const input = Object.fromEntries(Object.entries(kat.inputs.deposit).map(([k, v]) => [k, BigInt(v as string)]));
    const p = await prover.prove("deposit", input);
    expect(p.input.map(String)).toEqual([kat.inputs.deposit.chainId, kat.inputs.deposit.contractAddress, "1", kat.inputs.deposit.asset, kat.inputs.deposit.amount, kat.inputs.deposit.noteCommitment]);
    await expect(prover.prove("deposit", { ...input, salt: 1n })).rejects.toThrow();
  }, 60_000);
  it("refuses a tampered zkey", async () => {
    const bad = join(tmp, "bad");
    const s = await serveDir(release);
    await installArtifacts({ dir: bad, baseUrl: s.url });
    s.server.close();
    const z = readFileSync(join(bad, "deposit.zkey"));
    z[z.length - 10] ^= 1;
    writeFileSync(join(bad, "deposit.zkey"), z);
    await expect(createProver({ dir: bad }).prove("deposit", {})).rejects.toThrow(/hash mismatch/);
  }, 60_000);
});
