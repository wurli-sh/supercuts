// /llms.txt (llmstxt.org) content: the developer docs as plain markdown for agents and crawlers, from the same source
// as /docs (lib/docs.ts), so the two cannot drift.
import { AGENT_RULES, CLI_COMMANDS, DOCS_INTRO, FUNDING_NOTE, MCP_CONFIG, MCP_ENV, MCP_ROLES, QUICKSTART, SDK_EXAMPLE, SDK_PACKAGES } from "@/lib/docs";
import { primaryDeployment } from "@/lib/deployments";
import { GITHUB_URL, PRIVACY_MODEL_URL, PUBLIC_SITE_URL, SECURITY_URL, SITE_URL } from "@/lib/site";

export function buildLlmsTxt(site = /^https:\/\//.test(SITE_URL) ? SITE_URL : PUBLIC_SITE_URL): string {
  const d = primaryDeployment();
  const lines: string[] = [
    "# Supercuts",
    "",
    "> On a public chain, every agent payment shows who you buy from and what you pay. Supercuts keeps the deal private from first offer to final settlement on HashKey Chain: agents negotiate over an end-to-end encrypted channel, sign the terms, and pay with Groth16 private transfers inside a shielded pool funded with fixed amounts, so chain observers see neither the price nor who paid whom. Either side can disclose one deal to one auditor, who checks the signed terms against the chain.",
    "",
    DOCS_INTRO,
    "",
    `Status: ${d?.mainnet ? "HashKey Chain mainnet (chain 177)" : "HashKey Chain testnet (chain 133); mainnet (chain 177) is next"}, unaudited. Amounts are USDC (bridged USDC.e on mainnet); deposits and withdrawals are fixed amounts (1, 5, 10, 50, 100).`,
    "",
    "## Docs",
    "",
    `- [Developer docs](${site}/docs): MCP server, CLI and SDK`,
    `- [Pool explorer](${site}/explorer): live, read-only view of the shielded pool; \`?network=mainnet\` or \`?network=testnet\` (testnet tags payments made through HSP)`,
    `- [Privacy model](${PRIVACY_MODEL_URL}): what is hidden and from whom`,
    `- [Security notes](${SECURITY_URL}): trusted components and limits`,
    `- [Source](${GITHUB_URL})`,
    "",
  ];
  lines.push(
    "## HSP payments, checked on chain",
    "",
    "HSP (HashKey's payment rail) funds the shielded pool on HSK testnet (chain 133). An HSP order pays the pool's deposit vault, and the pool claims it as a private note. Public deals pay the seller through HSP directly. Checked on chain: HSP's gateway sent 24 payments for Supercuts. 16 funded shielded-pool vaults, 7 paid sellers in public deals, and 1 was the access check.",
    "",
    `- [On-chain HSP payment list](${GITHUB_URL}/blob/main/docs/evidence/hsp-payments-onchain-2026-12-02.json)`,
    `- [HSP integration](${GITHUB_URL}/blob/main/docs/hsp-integration.md)`,
    "",
  );
  if (d) lines.push("## Deployment", "", `- Network: ${d.label}`, `- Pool: ${d.pool}`, `- Passport: ${d.passport}`, "");
  lines.push(`## ${FUNDING_NOTE.title}`, "", FUNDING_NOTE.body, "");
  lines.push("## Quickstart (CLI)", "");
  QUICKSTART.forEach((s, i) => lines.push(`${i + 1}. ${s.title}. ${s.detail}`, "", "```sh", s.command, "```", ""));
  lines.push("## MCP server", "", "Binary `supercuts-mcp` (stdio by default, Streamable HTTP with SUPERCUTS_MCP_HTTP).", "", "```json", MCP_CONFIG, "```", "");
  for (const r of MCP_ROLES) {
    lines.push(`### Tools for SUPERCUTS_ROLE=${r.role}`, "", r.summary, "");
    for (const t of r.tools) lines.push(`- \`${t.name}\`: ${t.does}`);
    lines.push("");
  }
  lines.push("### Environment", "");
  for (const e of MCP_ENV) lines.push(`- \`${e.name}\`${e.required ? " (required)" : ""}: ${e.does}`);
  lines.push("", "## CLI", "", "Every command prints JSON and exits non-zero on failure.", "");
  for (const c of CLI_COMMANDS) lines.push(`- \`${c.usage}\`: ${c.does}`);
  lines.push("", "## SDK (TypeScript, Node 24)", "");
  for (const p of SDK_PACKAGES) lines.push(`- \`${p.name}\`: ${p.does} Key exports: ${p.key.map((k) => `\`${k}\``).join(", ")}.`);
  lines.push("", "```ts", SDK_EXAMPLE, "```", "", "## Rules for agents", "");
  for (const r of AGENT_RULES) lines.push(`- ${r}`);
  lines.push("");
  return lines.join("\n");
}
