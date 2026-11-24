// node --test scripts/*.test.mjs: offline unit tests for the autonomy tooling helpers (no RPC, no HSP, no Render).
import { test } from "node:test";
import assert from "node:assert/strict";
import { loadFunding, validateApprovals, validateFunding } from "./lib/ops.ts";
import { collectTxs, networkOf } from "./evidence-verify.ts";

const good = { mainnetDeploy: true, publishProvingKeyRelease: false, provisionHosting: true, deployLanding: true, maxMainnetSpendUsdc: 20, maxMainnetGasHsk: 0.3 };

test("approvals: the plan's H-0 example is valid", () => assert.deepEqual(validateApprovals(good), []));
test("approvals: missing flag, string cap, negative cap, unknown key", () => {
  const { deployLanding: _d, ...noFlag } = good;
  assert.match(validateApprovals(noFlag).join(), /deployLanding/);
  assert.match(validateApprovals({ ...good, maxMainnetSpendUsdc: "20" }).join(), /maxMainnetSpendUsdc/);
  assert.match(validateApprovals({ ...good, maxMainnetGasHsk: -1 }).join(), /maxMainnetGasHsk/);
  assert.match(validateApprovals({ ...good, mainnetDeply: true }).join(), /unknown key mainnetDeply/);
  assert.match(validateApprovals(["x"]).join(), /object/);
  assert.deepEqual(validateApprovals({ ...good, $comment: "ok" }), []);
});

test("funding: the committed config is consistent", () => assert.deepEqual(validateFunding(loadFunding()), []));
test("funding: a testnet-only wallet on mainnet is refused", () => {
  const f = loadFunding();
  f.requirements.push({ step: "H-3", wallet: "hspPayer", network: "hsk-mainnet", asset: "native", min: "1", why: "x" });
  assert.match(validateFunding(f).join(), /testnet-only/);
});
test("funding: token on the wrong network is refused", () => {
  const f = loadFunding();
  f.requirements.push({ step: "H-3", wallet: "deployer", network: "hsk-mainnet", asset: "hsk-testnet-usdc", min: "1", why: "x" });
  assert.match(validateFunding(f).join(), /is on hsk-testnet/);
});

test("evidence: tx-hash keys are collected, file/content hashes are not", () => {
  const h = (c) => "0x" + c.repeat(64);
  const found = collectTxs("f.json", {
    network: "hsk-testnet",
    steps: [{ tx: h("a"), from: "0x" + "1".repeat(40), status: "success" }, { claimTx: h("b") }],
    setup: { hash: h("c"), sha256: h("d") },
  });
  assert.deepEqual(found.map((x) => x.hash), [h("a"), h("b")]);
  assert.equal(found[0].from, "0x" + "1".repeat(40));
  assert.equal(networkOf({ deployment: { network: "hsk-mainnet" } }), "hsk-mainnet");
});
