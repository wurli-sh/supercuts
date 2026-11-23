// Witness-level tests: every negative case must fail with a circuit constraint ("Assert Failed").
import assert from "node:assert/strict";
import { test, before } from "node:test";
import { CIRCUITS, loadCalculator } from "./lib.mjs";
import { buildScenario, PUBLIC_SIGNALS, str } from "./scenario.mjs";

let S;
const calc = {};
const SUB_ORDER = "2736030358979909402780800718157159386076813972158567259200215660948447373041";

before(async () => {
  S = await buildScenario();
  for (const name of CIRCUITS) {
    calc[name] = await loadCalculator(name);
  }
});

const witness = (name, input) => calc[name].calculateWitness(str(input), true);
const ok = async (name, input) => { await witness(name, input); };
const bad = (name, getInput, mutate, label) => test(`${name}: ${label} fails`, async () => {
  const m = structuredClone(str(getInput()));
  mutate(m);
  await assert.rejects(witness(name, m), /Assert Failed/);
});

// ---- positive: public signals match the independent JS computation --------------------------
for (const [name, key] of [["deposit", "deposit"], ["deposit", "deposit2"], ["transfer", "transfer"],
  ["withdraw", "withdraw"], ["withdraw", "withdrawFull"]]) {
  test(`${name}: valid witness (${key}) and public signals`, async () => {
    const w = await calc[name].calculateWitness(str(S[key]), true);
    const expected = PUBLIC_SIGNALS[name].map((f) => BigInt(str(S[key])[f]));
    // public signals follow the constant 1 in the witness
    assert.deepEqual(Array.from(w.slice(1, 1 + expected.length), String), expected.map(String));
  });
}

test("withdraw: change amount 0 is valid and hits the full-withdraw shape", async () => {
  assert.equal(S.withdrawFull.changeAmount, 0n);
  await ok("withdraw", S.withdrawFull);
});

// ---- deposit --------------------------------------------------------------------------------
bad("deposit", () => S.deposit, (m) => { m.amount = "0"; }, "zero amount");
bad("deposit", () => S.deposit, (m) => { m.spendTag = "0"; }, "zero spend tag");
bad("deposit", () => S.deposit, (m) => { m.noteCommitment = String(BigInt(m.noteCommitment) + 1n); }, "wrong commitment");
bad("deposit", () => S.deposit, (m) => { m.privateChainId = "1"; }, "private domain mismatch");

// ---- transfer -------------------------------------------------------------------------------
bad("transfer", () => S.transfer, (m) => { m.inputAmount = String(BigInt(m.inputAmount) + 1n); }, "inputAmount != amount + change");
bad("transfer", () => S.transfer, (m) => { m.amount = "0"; m.changeAmount = m.inputAmount; }, "zero amount");
bad("transfer", () => S.transfer, (m) => { m.root = String(BigInt(m.root) + 1n); }, "wrong root");
bad("transfer", () => S.transfer, (m) => { m.dealCommitment = String(BigInt(m.dealCommitment) + 1n); }, "mutated dealCommitment");
bad("transfer", () => S.transfer, (m) => { m.buyerS = String(BigInt(m.buyerS) + 1n); }, "bad buyer signature");
bad("transfer", () => S.transfer, (m) => { m.sellerS = String(BigInt(m.sellerS) + 1n); }, "bad seller signature");
bad("transfer", () => S.transfer, (m) => { m.sellerR8x = m.buyerR8x; m.sellerR8y = m.buyerR8y; }, "seller signature swapped for buyer's");
bad("transfer", () => S.transfer, (m) => { m.buyerS = SUB_ORDER; }, "buyer S at subgroup order");
bad("transfer", () => S.transfer, (m) => { m.pathIndices[0] = "2"; }, "non-binary path index");
bad("transfer", () => S.transfer, (m) => { m.pathIndices[3] = String(1n - BigInt(m.pathIndices[3])); }, "flipped path direction");
bad("transfer", () => S.transfer, (m) => { m.changeSpendTag = String(BigInt(m.changeSpendTag) + 1n); }, "fabricated change tag");
bad("transfer", () => S.transfer, (m) => { m.changeSpendSecret = "0"; }, "zero change secret");
bad("transfer", () => S.transfer, (m) => { m.inputSpendSecret = "0"; }, "zero input spend secret");
bad("transfer", () => S.transfer, (m) => {
  m.amount = String(BigInt(m.amount) + 1n); m.changeAmount = String(BigInt(m.changeAmount) - 1n);
}, "conserved but unauthorized price");
bad("transfer", () => S.transfer, (m) => { m.expiry = String(BigInt(m.expiry) + 1n); }, "mutated expiry");
bad("transfer", () => S.transfer, (m) => { m.buyerAx = "0"; m.buyerAy = "1"; }, "identity buyer key");

// ---- withdraw (partial) ---------------------------------------------------------------------
bad("withdraw", () => S.withdraw, (m) => { m.noteAmount = String(BigInt(m.noteAmount) + 1n); }, "noteAmount != amount + changeAmount");
bad("withdraw", () => S.withdraw, (m) => { m.amount = "0"; }, "zero amount");
bad("withdraw", () => S.withdraw, (m) => { m.root = String(BigInt(m.root) + 1n); }, "wrong root");
bad("withdraw", () => S.withdraw, (m) => { m.pathIndices[0] = "2"; }, "non-binary path index");
bad("withdraw", () => S.withdraw, (m) => { m.changeSpendSecret = "0"; }, "zero changeSpendSecret");
bad("withdraw", () => S.withdraw, (m) => { m.changeCommitment = String(BigInt(m.changeCommitment) + 1n); }, "fabricated change commitment");
bad("withdraw", () => S.withdraw, (m) => { m.ownerAx = "1"; }, "wrong owner key on input note");
bad("withdraw", () => S.withdraw, (m) => { m.spendSecret = "0"; }, "zero spend secret");
bad("withdraw", () => S.withdraw, (m) => { m.privateRecipient = "5"; }, "recipient mismatch");
bad("withdraw", () => S.withdraw, (m) => {
  m.amount = String(BigInt(m.amount) + 1n); // conservation now broken against noteAmount
}, "amount inflated");

test("withdraw: change note to a different owner key fails", async () => {
  // Rebuild the change commitment for a different owner key; circuit pins change to ownerAx/Ay.
  const { poseidon, domain, seller, buyer } = S;
  const w = str(S.withdraw);
  const tag = poseidon([2006n, BigInt(w.changeSpendSecret)]);
  const other = poseidon([2010n, domain, BigInt(w.asset), BigInt(w.changeAmount), ...buyer, tag, BigInt(w.changeSalt)]);
  assert.notEqual(other, BigInt(w.changeCommitment));
  assert.notDeepEqual(buyer, seller);
  const m = structuredClone(w);
  m.changeCommitment = other.toString();
  await assert.rejects(witness("withdraw", m), /Assert Failed/);
});
