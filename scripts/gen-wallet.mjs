// Usage: node scripts/gen-wallet.mjs <name>. Writes ~/.supercuts/wallets/<name>.json (0600, dir 0700). Prints ONLY the address.
import { chmodSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { resolve } from "node:path";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";

const name = process.argv[2];
if (!/^[a-z0-9-]+$/.test(name ?? "")) throw new Error("usage: gen-wallet.mjs <name>");
const dir = resolve(homedir(), ".supercuts/wallets");
mkdirSync(dir, { recursive: true, mode: 0o700 });
chmodSync(dir, 0o700);
const file = resolve(dir, `${name}.json`);
if (existsSync(file)) throw new Error(`${file} exists; refusing to overwrite`);
const privateKey = generatePrivateKey();
const { address } = privateKeyToAccount(privateKey);
writeFileSync(file, JSON.stringify({ address, privateKey }, null, 2) + "\n", { mode: 0o600 });
console.log(address);
