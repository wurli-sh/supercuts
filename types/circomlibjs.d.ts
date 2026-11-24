declare module "circomlibjs" {
  export function buildPoseidon(): Promise<any>;
  export function buildEddsa(): Promise<any>;
  export function buildBabyjub(): Promise<any>;
  export const poseidonContract: { createCode(n: number): string };
}
declare module "snarkjs" {
  export const groth16: any;
  export const wtns: any;
  export const zKey: any;
}
