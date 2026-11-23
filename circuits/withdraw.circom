// SPDX-License-Identifier: Apache-2.0
// Supercuts change (D-24): partial withdraw. The circuit adds a change output so a seller
// withdraws a fixed amount and keeps the remainder as a private note.
pragma circom 2.2.3;

include "circomlib/circuits/poseidon.circom";
include "circomlib/circuits/bitify.circom";

template WithdrawNote(depth) {
    signal input chainId;
    signal input contractAddress;
    signal input verifierVersion;
    signal input asset;
    signal input root;
    signal input noteNullifier;
    signal input recipient;
    signal input amount;            // withdrawn amount (not the note's value)
    signal input changeCommitment;

    signal input ownerAx;
    signal input ownerAy;
    signal input spendSecret;
    signal input salt;
    signal input pathElements[depth];
    signal input pathIndices[depth];
    signal input privateChainId;
    signal input privateContractAddress;
    signal input privateVerifierVersion;
    signal input privateRecipient;

    signal input noteAmount;
    signal input changeAmount;
    signal input changeSpendSecret;
    signal input changeSalt;

    component chainBits = Num2Bits(64);
    chainBits.in <== chainId;
    component contractBits = Num2Bits(160);
    contractBits.in <== contractAddress;
    component versionBits = Num2Bits(32);
    versionBits.in <== verifierVersion;
    component assetBits = Num2Bits(160);
    assetBits.in <== asset;
    component recipientBits = Num2Bits(160);
    recipientBits.in <== recipient;
    component amountBits = Num2Bits(128);
    amountBits.in <== amount;
    component noteAmountBits = Num2Bits(128);
    noteAmountBits.in <== noteAmount;
    component changeAmountBits = Num2Bits(128);
    changeAmountBits.in <== changeAmount;
    component amountZero = IsZero();
    amountZero.in <== amount;
    amountZero.out === 0;
    component spendZero = IsZero();
    spendZero.in <== spendSecret;
    spendZero.out === 0;
    privateChainId === chainId;
    privateContractAddress === contractAddress;
    privateVerifierVersion === verifierVersion;
    privateRecipient === recipient;

    // Conservation: three 128-bit quantities cannot wrap the field.
    noteAmount === amount + changeAmount;

    component spendTag = Poseidon(2);
    spendTag.inputs[0] <== 2006;
    spendTag.inputs[1] <== spendSecret;
    component noteDomain = Poseidon(3);
    noteDomain.inputs[0] <== chainId;
    noteDomain.inputs[1] <== contractAddress;
    noteDomain.inputs[2] <== verifierVersion;
    component note = Poseidon(8);
    note.inputs[0] <== 2010;
    note.inputs[1] <== noteDomain.out;
    note.inputs[2] <== asset;
    note.inputs[3] <== noteAmount;
    note.inputs[4] <== ownerAx;
    note.inputs[5] <== ownerAy;
    note.inputs[6] <== spendTag.out;
    note.inputs[7] <== salt;
    component nullifier = Poseidon(4);
    nullifier.inputs[0] <== 2011;
    nullifier.inputs[1] <== noteDomain.out;
    nullifier.inputs[2] <== spendSecret;
    nullifier.inputs[3] <== note.out;
    nullifier.out === noteNullifier;

    signal pathNode[depth + 1];
    component branch[depth];
    pathNode[0] <== note.out;
    for (var i = 0; i < depth; i++) {
        pathIndices[i] * (pathIndices[i] - 1) === 0;
        branch[i] = Poseidon(2);
        branch[i].inputs[0] <== pathNode[i] + pathIndices[i] * (pathElements[i] - pathNode[i]);
        branch[i].inputs[1] <== pathElements[i] + pathIndices[i] * (pathNode[i] - pathElements[i]);
        pathNode[i + 1] <== branch[i].out;
    }
    pathNode[depth] === root;

    // Change goes back to the same owner key; its tag derives from a non-zero secret so a
    // fabricated tag cannot strand the change.
    component changeSecretZero = IsZero();
    changeSecretZero.in <== changeSpendSecret;
    changeSecretZero.out === 0;
    component changeTag = Poseidon(2);
    changeTag.inputs[0] <== 2006;
    changeTag.inputs[1] <== changeSpendSecret;
    component changeNote = Poseidon(8);
    changeNote.inputs[0] <== 2010;
    changeNote.inputs[1] <== noteDomain.out;
    changeNote.inputs[2] <== asset;
    changeNote.inputs[3] <== changeAmount;
    changeNote.inputs[4] <== ownerAx;
    changeNote.inputs[5] <== ownerAy;
    changeNote.inputs[6] <== changeTag.out;
    changeNote.inputs[7] <== changeSalt;
    changeNote.out === changeCommitment;
}

component main {public [chainId, contractAddress, verifierVersion, asset, root, noteNullifier, recipient, amount, changeCommitment]} = WithdrawNote(20);
