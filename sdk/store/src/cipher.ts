// Column encryption (P2.2): XChaCha20-Poly1305, key = HKDF-SHA256(SUPERCUTS_STATE_KEY), random nonce per row,
// AAD = "table|agent_id|primary key". Stored as nonce(24) || ciphertext.
import { xchacha20poly1305 } from "@noble/ciphers/chacha.js";
import { hkdf } from "@noble/hashes/hkdf.js";
import { sha256 } from "@noble/hashes/sha2.js";
import { hexToBytes, utf8ToBytes } from "@noble/hashes/utils.js";
import { randomBytes } from "node:crypto";

export class StateCipher {
  readonly #key: Uint8Array;
  constructor(stateKeyHex: string) {
    const raw = hexToBytes(stateKeyHex.replace(/^0x/, ""));
    if (raw.length !== 32) throw new Error("SUPERCUTS_STATE_KEY must be 32 bytes hex");
    this.#key = hkdf(sha256, raw, utf8ToBytes("supercuts/state/v1"), utf8ToBytes("columns"), 32);
  }
  static aad(table: string, agentId: string, pk: string): Uint8Array {
    return utf8ToBytes(`${table}|${agentId}|${pk}`);
  }
  seal(plain: Uint8Array, aad: Uint8Array): Uint8Array {
    const nonce = new Uint8Array(randomBytes(24));
    const ct = xchacha20poly1305(this.#key, nonce, aad).encrypt(plain);
    const out = new Uint8Array(24 + ct.length);
    out.set(nonce);
    out.set(ct, 24);
    return out;
  }
  open(sealed: Uint8Array, aad: Uint8Array): Uint8Array {
    if (sealed.length < 24 + 16) throw new Error("ciphertext too short");
    return xchacha20poly1305(this.#key, sealed.subarray(0, 24), aad).decrypt(sealed.subarray(24));
  }
  sealJson(v: unknown, aad: Uint8Array): Uint8Array {
    return this.seal(utf8ToBytes(JSON.stringify(v, (_k, x) => (typeof x === "bigint" ? { $big: x.toString() } : x))), aad);
  }
  openJson<T = unknown>(sealed: Uint8Array, aad: Uint8Array): T {
    return JSON.parse(new TextDecoder().decode(this.open(sealed, aad)), (_k, x) =>
      x && typeof x === "object" && typeof x.$big === "string" && Object.keys(x).length === 1 ? BigInt(x.$big) : x) as T;
  }
}
export const newStateKey = (): string => randomBytes(32).toString("hex");
