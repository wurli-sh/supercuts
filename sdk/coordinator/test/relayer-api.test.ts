// HttpRelayer: health retries while a free-tier service wakes up, error mapping, and the signed-request format.
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { recoverMessageAddress } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { HttpRelayer, RelayerError, signRequest, signedRequestMessage } from "../src/relayer-api.ts";

let healthCalls = 0;
const posts: { path: string; body: unknown }[] = [];
const server: Server = createServer((req, res) => {
  if (req.url === "/health") {
    healthCalls++;
    res.writeHead(healthCalls < 3 ? 503 : 200, { "content-type": "application/json" });
    return res.end(JSON.stringify({ ok: healthCalls >= 3 }));
  }
  let raw = "";
  req.on("data", (c) => { raw += c; });
  req.on("end", () => {
    posts.push({ path: req.url ?? "", body: JSON.parse(raw) });
    if (req.url === "/relay/claim") { res.writeHead(400, { "content-type": "application/json" }); return res.end(JSON.stringify({ error: "bad proof" })); }
    if (req.url === "/relay/withdraw") { res.writeHead(502); return res.end("not json"); }
    res.writeHead(200, { "content-type": "application/json" });
    res.end(JSON.stringify({ txHash: "0x01" }));
  });
});
let base = "";
beforeAll(() => new Promise<void>((ok) => server.listen(0, "127.0.0.1", () => { base = `http://127.0.0.1:${(server.address() as AddressInfo).port}/`; ok(); })));
afterAll(() => { server.close(); });

const proof = { a: [1n, 2n], b: [[3n, 4n], [5n, 6n]], c: [7n, 8n], input: [9n] } as never;

describe("HttpRelayer", () => {
  it("retries /health with backoff until the service answers", async () => {
    const r = new HttpRelayer(base);
    expect(r.base).toBe(base.replace(/\/$/, ""));
    expect(await r.health(4)).toEqual({ ok: true });
    expect(healthCalls).toBe(3);
  });

  it("gives up on /health after the retry budget", async () => {
    await expect(new HttpRelayer("http://127.0.0.1:1").health(0)).rejects.toThrow();
  });

  it("posts proofs as decimal strings and maps errors to RelayerError", async () => {
    const r = new HttpRelayer(base);
    expect(await r.transfer(proof)).toEqual({ txHash: "0x01" });
    expect(posts.at(-1)).toEqual({ path: "/relay/transfer", body: { proof: { a: ["1", "2"], b: [["3", "4"], ["5", "6"]], c: ["7", "8"], input: ["9"] } } });

    const err = await r.claim(proof).catch((e) => e);
    expect(err).toBeInstanceOf(RelayerError);
    expect(err.status).toBe(400);
    expect(err.message).toBe("relayer 400: bad proof");

    const bad = await r.withdraw(proof).catch((e) => e);
    expect(bad).toBeInstanceOf(RelayerError);
    expect(bad.status).toBe(502);
    expect(bad.body).toEqual({});
  });

  it("sends eip3009, register and public-settlement requests to their routes", async () => {
    const r = new HttpRelayer(base);
    await r.eip3009({ authorization: {}, signature: "0x", target: { kind: "seller", handle: "nova" } });
    await r.register({ payload: {}, signer: "0x0", signature: "0x", expiresAt: 0, nonce: "n" } as never);
    await r.publicSettlement({ payload: {}, signer: "0x0", signature: "0x", expiresAt: 0, nonce: "n" } as never);
    expect(posts.slice(-3).map((p) => p.path)).toEqual(["/relay/eip3009", "/passports", "/public-settlements"]);
  });
});

describe("signed requests", () => {
  it("signs the action, payload, expiry and nonce, recoverable to the signer", async () => {
    const account = privateKeyToAccount("0x59c6995e998f97a5a0044966f0945389dc9e86dae88c7a8412f4603b6b78690d");
    const before = Math.floor(Date.now() / 1000);
    const req = await signRequest("register", account, { handle: "alice", amount: 5n }, 60);
    expect(req.signer).toBe(account.address);
    expect(req.expiresAt).toBeGreaterThanOrEqual(before + 60);
    const message = signedRequestMessage("register", req);
    expect(message.startsWith("supercuts/v1/register\n")).toBe(true);
    expect(await recoverMessageAddress({ message, signature: req.signature })).toBe(account.address);
    // a different action does not verify against the same signature
    expect(await recoverMessageAddress({ message: signedRequestMessage("withdraw", req), signature: req.signature })).not.toBe(account.address);
  });

  it("refuses an account that cannot sign", async () => {
    await expect(signRequest("x", { address: "0x0" } as never, {})).rejects.toThrow(/cannot sign/);
  });
});
