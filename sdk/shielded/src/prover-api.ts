import type { CircuitInput } from "./witness.ts";

export type CircuitName = "deposit" | "transfer" | "withdraw";
/** Solidity call arguments: a, b, c and the public inputs (snarkjs exportSolidityCallData order). */
export interface ProofCalldata {
  a: [bigint, bigint];
  b: [[bigint, bigint], [bigint, bigint]];
  c: [bigint, bigint];
  input: bigint[];
}
/** Injected into the coordinator (D-29): only local processes construct a real one. */
export interface Prover {
  prove(circuit: CircuitName, input: CircuitInput): Promise<ProofCalldata>;
}
/** What hosted services get: any attempt to prove fails loudly. */
export const noProver: Prover = {
  prove() {
    return Promise.reject(new Error("proving-not-available"));
  },
};
