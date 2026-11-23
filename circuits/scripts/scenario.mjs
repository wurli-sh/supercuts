// Deterministic test scenario builder: valid inputs for deposit, transfer and withdraw.
// TEST-ONLY secrets derived from labelled hashes; never used outside tests.
import { createHash } from "node:crypto";
import { buildEddsa } from "circomlibjs";

const PRIME = 21888242871839275222246405745257275088548364400416034343698204186575808495617n;
export const DEPTH = 20;
let RUN = "";
const h = (label) => createHash("sha256").update(`SUPERCUTS_TEST_ONLY_${RUN}${label}`).digest("hex");
const field = (label) => BigInt(`0x${h(label)}`) % PRIME;
const limbs = (label) => [BigInt(`0x${h(label).slice(0, 32)}`), BigInt(`0x${h(label).slice(32)}`)];
export const str = (v) => JSON.parse(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? x.toString() : x)));

let ctx;
export async function crypto() {
  if (ctx) return ctx;
  const eddsa = await buildEddsa();
  const F = eddsa.babyJub.F;
  const poseidon = (items) => F.toObject(eddsa.poseidon(items));
  ctx = { eddsa, F, poseidon };
  return ctx;
}

/** Merkle path over the pool's tree (zero leaf = 0, depth 20, Poseidon(2)). */
export function merkle(poseidon, leaves, selectedIndex) {
  const zero = [0n];
  for (let l = 0; l < DEPTH; l++) zero.push(poseidon([zero[l], zero[l]]));
  let nodes = new Map(leaves.map((leaf, i) => [i, leaf]));
  let index = selectedIndex;
  const pathElements = [];
  const pathIndices = [];
  for (let l = 0; l < DEPTH; l++) {
    pathElements.push(nodes.get(index ^ 1) ?? zero[l]);
    pathIndices.push(BigInt(index & 1));
    const parents = new Map();
    for (const pos of nodes.keys()) {
      const parent = Math.floor(pos / 2);
      if (parents.has(parent)) continue;
      parents.set(parent, poseidon([nodes.get(parent * 2) ?? zero[l], nodes.get(parent * 2 + 1) ?? zero[l]]));
    }
    nodes = parents;
    index = Math.floor(index / 2);
  }
  return { root: nodes.get(0) ?? zero[DEPTH], pathElements, pathIndices };
}

/**
 * Scenario: buyer deposits note A (inputAmount); a deal pays `amount` to the seller (payment note P)
 * and returns change C to the buyer; the seller withdraws `withdrawAmount` of P (change W1), and the
 * buyer withdraws all of C (change amount 0). A second, unrelated deposit note B is also built.
 */
export async function buildScenario({
  chainId = 31337n, contractAddress = 0x1111111111111111111111111111111111111111n, verifierVersion = 1n,
  asset = 0x2222222222222222222222222222222222222222n,
  inputAmount = 50_000_000n, amount = 37_000_000n, withdrawAmount = 30_000_000n,
  secondDepositAmount = 10_000_000n, expiry = 4102444800n,
  recipient = 0x3333333333333333333333333333333333333333n,
  runId = "", // optional salt for fresh secrets; proofs still assume an empty tree
} = {}) {
  RUN = runId;
  const { eddsa, F, poseidon } = await crypto();
  const buyerPriv = Buffer.from(h("buyer-key"), "hex");
  const sellerPriv = Buffer.from(h("seller-key"), "hex");
  const buyer = eddsa.prv2pub(buyerPriv).map((v) => F.toObject(v));
  const seller = eddsa.prv2pub(sellerPriv).map((v) => F.toObject(v));
  const domain = poseidon([chainId, contractAddress, verifierVersion]);
  const note = (amt, owner, tag, salt) => poseidon([2010n, domain, asset, amt, ...owner, tag, salt]);
  const tagOf = (secret) => poseidon([2006n, secret]);
  const nullifierOf = (secret, commitment) => poseidon([2011n, domain, secret, commitment]);

  // Note A (buyer, from deposit #1)
  const aSecret = field("A-spend");
  const aSalt = field("A-salt");
  const aCommitment = note(inputAmount, buyer, tagOf(aSecret), aSalt);
  const deposit = {
    chainId, contractAddress, verifierVersion, asset, amount: inputAmount, noteCommitment: aCommitment,
    ownerAx: buyer[0], ownerAy: buyer[1], spendTag: tagOf(aSecret), salt: aSalt,
    privateChainId: chainId, privateContractAddress: contractAddress, privateVerifierVersion: verifierVersion,
  };
  // Note B (second, independent deposit)
  const bSecret = field("B-spend");
  const bSalt = field("B-salt");
  const bCommitment = note(secondDepositAmount, buyer, tagOf(bSecret), bSalt);
  const deposit2 = {
    ...deposit, amount: secondDepositAmount, noteCommitment: bCommitment, spendTag: tagOf(bSecret), salt: bSalt,
  };

  // Transfer: spend A (leaf 0)
  const tree0 = merkle(poseidon, [aCommitment], 0);
  const changeAmount = inputAmount - amount;
  const dealId = BigInt(`0x${h("deal").slice(0, 32)}`);
  const [transcriptRootLo, transcriptRootHi] = limbs("transcript");
  const [serviceDigestLo, serviceDigestHi] = limbs("service");
  const [settlementNonceLo, settlementNonceHi] = limbs("nonce");
  const recipientSpendSecret = field("seller-spend");
  const recipientSpendTag = tagOf(recipientSpendSecret);
  const changeSpendSecret = field("change-spend");
  const changeSpendTag = tagOf(changeSpendSecret);
  const changeSalt = field("change-salt");
  const blinding = field("blinding");
  const revision = 1n;
  const paymentSalt = poseidon([2009n, domain, settlementNonceLo, settlementNonceHi]);
  const termsA = poseidon([2001n, domain, dealId, revision, transcriptRootLo, transcriptRootHi]);
  const termsB = poseidon([serviceDigestLo, serviceDigestHi, settlementNonceLo, settlementNonceHi, asset, amount]);
  const termsC = poseidon([...buyer, ...seller, recipientSpendTag, paymentSalt]);
  const dealCommitment = poseidon([2002n, termsA, termsB, termsC, blinding, expiry]);
  const dealNullifier = poseidon([2003n, domain, ...buyer, settlementNonceLo, settlementNonceHi]);
  const paymentCommitment = note(amount, seller, recipientSpendTag, paymentSalt);
  const changeCommitment = note(changeAmount, buyer, changeSpendTag, changeSalt);
  const buyerSig = eddsa.signPoseidon(buyerPriv, eddsa.poseidon([2004n, domain, dealCommitment]));
  const sellerSig = eddsa.signPoseidon(sellerPriv, eddsa.poseidon([2005n, domain, dealCommitment]));
  const transfer = {
    chainId, contractAddress, verifierVersion, asset, dealCommitment, dealNullifier,
    root: tree0.root, inputNullifier: nullifierOf(aSecret, aCommitment), paymentCommitment, changeCommitment, expiry,
    dealId, revision, transcriptRootLo, transcriptRootHi, serviceDigestLo, serviceDigestHi,
    settlementNonceLo, settlementNonceHi, amount, blinding,
    buyerAx: buyer[0], buyerAy: buyer[1], sellerAx: seller[0], sellerAy: seller[1], recipientSpendTag,
    buyerR8x: F.toObject(buyerSig.R8[0]), buyerR8y: F.toObject(buyerSig.R8[1]), buyerS: buyerSig.S,
    sellerR8x: F.toObject(sellerSig.R8[0]), sellerR8y: F.toObject(sellerSig.R8[1]), sellerS: sellerSig.S,
    inputAmount, inputSalt: aSalt, inputSpendSecret: aSecret,
    pathElements: tree0.pathElements, pathIndices: tree0.pathIndices,
    changeAmount, changeSpendTag, changeSpendSecret, changeSalt,
  };

  // Tree after the transfer: [A, P, C]
  const tree1 = (i) => merkle(poseidon, [aCommitment, paymentCommitment, changeCommitment], i);
  const withdrawBase = {
    chainId, contractAddress, verifierVersion, asset, recipient,
    ownerAx: 0n, ownerAy: 0n, privateChainId: chainId, privateContractAddress: contractAddress,
    privateVerifierVersion: verifierVersion, privateRecipient: recipient,
  };
  // W1: seller withdraws part of P, change stays private
  const w1ChangeAmount = amount - withdrawAmount;
  const w1ChangeSecret = field("W1-change-spend");
  const w1ChangeSalt = field("W1-change-salt");
  const w1Change = note(w1ChangeAmount, seller, tagOf(w1ChangeSecret), w1ChangeSalt);
  const tP = tree1(1);
  const withdraw = {
    ...withdrawBase, ownerAx: seller[0], ownerAy: seller[1], root: tP.root,
    noteNullifier: nullifierOf(recipientSpendSecret, paymentCommitment), amount: withdrawAmount,
    changeCommitment: w1Change, spendSecret: recipientSpendSecret, salt: paymentSalt,
    pathElements: tP.pathElements, pathIndices: tP.pathIndices,
    noteAmount: amount, changeAmount: w1ChangeAmount, changeSpendSecret: w1ChangeSecret, changeSalt: w1ChangeSalt,
  };
  // W2: buyer withdraws all of C, change amount 0
  const w2ChangeSecret = field("W2-change-spend");
  const w2ChangeSalt = field("W2-change-salt");
  const w2Change = note(0n, buyer, tagOf(w2ChangeSecret), w2ChangeSalt);
  const tC = tree1(2);
  const withdrawFull = {
    ...withdrawBase, ownerAx: buyer[0], ownerAy: buyer[1], root: tC.root,
    noteNullifier: nullifierOf(changeSpendSecret, changeCommitment), amount: changeAmount,
    changeCommitment: w2Change, spendSecret: changeSpendSecret, salt: changeSalt,
    pathElements: tC.pathElements, pathIndices: tC.pathIndices,
    noteAmount: changeAmount, changeAmount: 0n, changeSpendSecret: w2ChangeSecret, changeSalt: w2ChangeSalt,
  };
  return { deposit, deposit2, transfer, withdraw, withdrawFull, poseidon, F, eddsa, buyer, seller, domain };
}

export const PUBLIC_SIGNALS = {
  deposit: ["chainId", "contractAddress", "verifierVersion", "asset", "amount", "noteCommitment"],
  transfer: ["chainId", "contractAddress", "verifierVersion", "asset", "dealCommitment", "dealNullifier", "root",
    "inputNullifier", "paymentCommitment", "changeCommitment", "expiry"],
  withdraw: ["chainId", "contractAddress", "verifierVersion", "asset", "root", "noteNullifier", "recipient", "amount",
    "changeCommitment"],
};
