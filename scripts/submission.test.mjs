// node --test scripts/submission.test.mjs: the DoraHacks pack is built only from recorded evidence, never invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { buildSubmission } from "./lib/submission.ts";

const networks = {
  "hsk-mainnet": { chainId: 177, explorer: "https://hsk.blockscout.com" },
  "hsp-testnet": { chainId: 133, explorer: null },
};
const deployments = { "hsp-testnet": { network: "hsp-testnet", chainId: 133, pool: "0xPOOL", passport: "0xPASS", asset: "0xUSDC" } };
const e2eHsp = {
  file: "e2e-hsp-testnet-2026-11-26.json",
  data: {
    network: "hsp-testnet", date: "2026-11-26T00:00:00Z", pass: true, endpoints: { hsp: "https://mcp-qa.hashkeymerchant.com/" }, checks: [{ check: "a", pass: true }, { check: "b", pass: true }],
    prefund: { flowId: "flow-1", fundingTx: "0xF", claimTx: "0xC", rail: "hsp" },
    shieldedDeal: { settlement: { txHash: "0xT" } },
  },
};
const e2eLocal = { file: "e2e-local-2026-11-24.json", data: { network: "local", date: "2026-11-24T00:00:00Z", pass: true, checks: [], prefund: { flowId: "emu", fundingTx: "0x1", claimTx: "0x2", rail: "hsp" }, shieldedDeal: { settlement: { txHash: "0x3" } } } };
const gates = [
  { file: "gate-g1-2026-11-23.json", data: { gate: "g1", date: "2026-11-23T00:00:00Z", pass: false, results: [{ check: "x", pass: true }, { check: "mainnet", pass: false }] } },
  { file: "gate-g3-2026-11-24.json", data: { gate: "g3", date: "2026-11-24T00:00:00Z", pass: true, results: [{ check: "y", pass: true }] } },
];
const base = { networks, deployments, evidence: [e2eHsp, e2eLocal, ...gates], files: { readme: true, notice: true, demo: false } };

test("HSP evidence table uses only real-HSP runs, labelled with their network; the local emulator is excluded", () => {
  const s = buildSubmission(base);
  assert.deepEqual(s.hspRows, [{ network: "hsp-testnet", flowId: "flow-1", paymentTx: "0xF", claimTx: "0xC", poolTx: "0xT", file: "e2e-hsp-testnet-2026-11-26.json" }]);
  assert.match(s.markdown, /\| hsp-testnet \(133\) \| `flow-1` \|/);
  assert.doesNotMatch(s.markdown, /`emu`/);
});

test("a run against another HSP URL (an emulator, a mirror) is not HSP evidence", () => {
  const fake = { file: "e2e-hsp-testnet-2026-11-27.json", data: { ...e2eHsp.data, endpoints: { hsp: "http://127.0.0.1:9999/" } } };
  const s = buildSubmission({ ...base, evidence: [fake, e2eLocal] });
  assert.equal(s.hspRows.length, 0);
  assert.ok(s.missing.some((m) => /HSP evidence/i.test(m)));
});

test("deployments link to the explorer only where one is configured", () => {
  const withMainnet = { ...base, deployments: { ...deployments, "hsk-mainnet": { network: "hsk-mainnet", chainId: 177, pool: "0xMAIN", passport: "0xMP", asset: "0xE" } } };
  const md = buildSubmission(withMainnet).markdown;
  assert.match(md, /\[`0xMAIN`\]\(https:\/\/hsk\.blockscout\.com\/address\/0xMAIN\)/);
  assert.match(md, /`0xPOOL`/);
  assert.doesNotMatch(md, /blockscout\.com\/address\/0xPOOL/);
});

test("gates report the latest file per gate with pass counts", () => {
  const later = { file: "gate-g1-2026-11-25.json", data: { gate: "g1", date: "2026-11-25T00:00:00Z", pass: true, results: [{ check: "x", pass: true }] } };
  const s = buildSubmission({ ...base, evidence: [...base.evidence, later] });
  assert.deepEqual(s.gates.map((g) => [g.gate, g.pass, g.passed, g.total]), [["g1", true, 1, 1], ["g3", true, 1, 1]]);
});

test("missing items are listed so nothing is submitted silently incomplete", () => {
  const s = buildSubmission(base);
  assert.ok(s.missing.some((m) => /mainnet deployment/i.test(m)));
  assert.ok(s.missing.some((m) => /demo/i.test(m)));
  assert.ok(s.missing.some((m) => /e2e:mainnet/i.test(m)));
  assert.ok(!s.missing.some((m) => /HSP evidence/i.test(m)));
  const none = buildSubmission({ ...base, evidence: [e2eLocal] });
  assert.ok(none.missing.some((m) => /HSP evidence/i.test(m)));
});
