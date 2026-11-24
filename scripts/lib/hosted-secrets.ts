// Hosted secrets for one environment, kept on the owner's machine only: ~/.supercuts/hosted/<env>.json (0600, dir 0700).
// Holds the Postgres role passwords, the services' state keys and the hosted seller agents' keys. Never printed or committed;
// provision-render reads it to set Render secrets.
import { chmodSync, existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { randomBytes } from "node:crypto";

export interface HostedSecrets {
  env: string;
  supabase?: { ref: string; poolerHost: string; poolerPort: number; relayerPassword: string; sellersPassword: string };
  stateKeys?: { relayer: string; sellers: string };
  sellerAgents?: { handle: string; walletKey: `0x${string}`; noteKey: `0x${string}`; transportKey: `0x${string}` }[];
}

const dir = () => join(homedir(), ".supercuts", "hosted");
export const secretsPath = (env: string) => join(dir(), `${env}.json`);

export function loadSecrets(env: string): HostedSecrets {
  const p = secretsPath(env);
  if (!existsSync(p)) return { env };
  if (statSync(p).mode & 0o077) throw new Error(`${p} must be 0600`);
  return JSON.parse(readFileSync(p, "utf8")) as HostedSecrets;
}

export function saveSecrets(s: HostedSecrets): void {
  mkdirSync(dir(), { recursive: true, mode: 0o700 });
  chmodSync(dir(), 0o700);
  const p = secretsPath(s.env);
  writeFileSync(p, JSON.stringify(s, null, 2) + "\n", { mode: 0o600 });
  chmodSync(p, 0o600);
}

export const newPassword = () => randomBytes(24).toString("base64url");
export const newHex32 = () => randomBytes(32).toString("hex");

/** Role connection string through Supavisor (IPv4; Render free has no IPv6). User is `<role>.<project ref>`. */
export function roleUrl(s: NonNullable<HostedSecrets["supabase"]>, role: "supercuts_relayer" | "supercuts_sellers"): string {
  const pw = role === "supercuts_relayer" ? s.relayerPassword : s.sellersPassword;
  return `postgresql://${role}.${s.ref}:${pw}@${s.poolerHost}:${s.poolerPort}/postgres`;
}
