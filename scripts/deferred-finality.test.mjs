// node --test: deferred finality bookkeeping (scripts/lib/deferred-finality.ts), offline.
import { test } from "node:test";
import assert from "node:assert/strict";
import { applyFinality } from "./lib/deferred-finality.ts";

const base = { pass: true, checks: [{ check: "relayer health", pass: true }], finality: { status: "pending", deferred: "x", waitingFor: ["shielded"] } };
const ok = (finalized) => ({ ok: finalized, checks: { buyerSignature: true, transcriptRoot: true, finalized } });

test("not yet finalized: stays pending, evidence checks untouched", () => {
  const { evidence, status } = applyFinality(base, [{ label: "shielded", v: ok(false) }], "t1");
  assert.equal(status, "pending");
  assert.equal(evidence.checks, base.checks);
  assert.deepEqual(evidence.finality.waitingFor, ["shielded"]);
  assert.equal(evidence["disclosure-shielded"], undefined);
});

test("finalized: adds the check and the disclosure the deploy guard reads", () => {
  const { evidence, status } = applyFinality(base, [{ label: "shielded", v: ok(true) }, { label: "public", v: ok(true) }], "t2");
  assert.equal(status, "finalized");
  assert.equal("waitingFor" in evidence.finality, false);
  assert.equal(evidence.pass, true);
  assert.equal(evidence["disclosure-public"].checks.finalized, true);
  assert.equal(evidence.checks.filter((c) => /finalized block/.test(c.check)).length, 2);
});

test("idempotent: re-applying replaces, never duplicates", () => {
  const once = applyFinality(base, [{ label: "shielded", v: ok(true) }], "t2").evidence;
  const twice = applyFinality(once, [{ label: "shielded", v: ok(true) }], "t3").evidence;
  assert.equal(twice.checks.length, once.checks.length);
});

test("a non-finality failure fails the run instead of waiting", () => {
  const bad = { ok: false, checks: { buyerSignature: false, finalized: true } };
  const { evidence, status } = applyFinality(base, [{ label: "shielded", v: bad }], "t4");
  assert.equal(status, "failed");
  assert.equal(evidence.pass, false);
});

test("an earlier failed run check keeps pass false", () => {
  const { evidence } = applyFinality({ ...base, pass: false, checks: [{ check: "x", pass: false }] }, [{ label: "shielded", v: ok(true) }], "t5");
  assert.equal(evidence.pass, false);
});
