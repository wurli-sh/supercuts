// Builds the DoraHacks submission text (H-10) from recorded evidence only: config/deployments, config/networks and
// docs/evidence. Anything not recorded yet is listed under "missing" instead of being written as done.

type Net = { chainId: number; explorer: string | null };
type Deployment = { network: string; chainId: number; pool: string; passport: string; asset: string };
type Evidence = { file: string; data: Record<string, any> };
export type SubmissionInput = {
  networks: Record<string, Net>;
  deployments: Record<string, Deployment>;
  evidence: Evidence[];
  files: { readme: boolean; notice: boolean; demo: boolean };
};
export type HspRow = { network: string; flowId: string; paymentTx: string; claimTx: string; poolTx: string; file: string };
export type GateRow = { gate: string; date: string; pass: boolean; passed: number; total: number; file: string };
export const THIRD_PARTY_NOTICES_HEADING = "THIRD-PARTY NOTICES";

const LINKS = {
  site: "https://supercuts-seoul-web.vercel.app",
  explorer: "https://supercuts-seoul-web.vercel.app/explorer",
  relayer: "https://supercuts-seoul-relayer.onrender.com",
  sellers: "https://supercuts-seoul-sellers.onrender.com",
};
/** Hosts of the real HSP MCP. A run against any other HSP_MCP_URL (an emulator, a mirror) is not HSP evidence. */
export const HSP_HOSTS = ["mcp-qa.hashkeymerchant.com", "mcp.hashkeymerchant.com"];
const realHsp = (url: unknown) => { try { return HSP_HOSTS.includes(new URL(String(url)).hostname); } catch { return false; } };
const ORDER = ["hsk-mainnet", "hsp-testnet", "hsk-testnet", "local"];
const byOrder = (a: string, b: string) => (ORDER.indexOf(a) + 99 * +(ORDER.indexOf(a) < 0)) - (ORDER.indexOf(b) + 99 * +(ORDER.indexOf(b) < 0));

export function buildSubmission(input: SubmissionInput) {
  const { networks, deployments, evidence, files } = input;
  const label = (n: string) => `${n} (${networks[n]?.chainId ?? deployments[n]?.chainId ?? "?"})`;
  const addr = (n: string, a: string) => (networks[n]?.explorer ? `[\`${a}\`](${networks[n].explorer}/address/${a})` : `\`${a}\``);
  const tx = (n: string, h: string) => (networks[n]?.explorer ? `[\`${h.slice(0, 10)}…\`](${networks[n].explorer}/tx/${h})` : `\`${h}\``);

  const e2e = evidence.filter((e) => /^e2e-/.test(e.file));
  // Real HSP only: the local run uses the HSP emulator, so its flow ids prove nothing about HSP.
  const hspRows: HspRow[] = e2e
    .filter((e) => e.data.network !== "local" && e.data.pass === true && e.data.prefund?.rail === "hsp" && e.data.prefund?.flowId && realHsp(e.data.endpoints?.hsp))
    .map((e) => ({ network: e.data.network, flowId: e.data.prefund.flowId, paymentTx: e.data.prefund.fundingTx, claimTx: e.data.prefund.claimTx, poolTx: e.data.shieldedDeal?.settlement?.txHash ?? "", file: e.file }));

  const latest = new Map<string, Evidence>();
  for (const g of evidence.filter((e) => /^gate-/.test(e.file))) {
    const cur = latest.get(g.data.gate);
    if (!cur || String(g.data.date) > String(cur.data.date)) latest.set(g.data.gate, g);
  }
  const gates: GateRow[] = [...latest.values()]
    .map((g) => ({ gate: g.data.gate, date: String(g.data.date).slice(0, 10), pass: g.data.pass === true, passed: g.data.results.filter((r: any) => r.pass).length, total: g.data.results.length, file: g.file }))
    .sort((a, b) => a.gate.localeCompare(b.gate));

  const missing: string[] = [];
  if (!deployments["hsk-mainnet"]) missing.push("HSK mainnet deployment (needs mainnet gas, H-2, and approvals)");
  if (!e2e.some((e) => e.data.network === "hsk-mainnet" && e.data.pass)) missing.push("e2e:mainnet evidence");
  if (hspRows.length === 0) missing.push("HSP evidence from a real HSP run (needs HSP QA access)");
  for (const g of ["g1", "g2", "g3"]) {
    const r = gates.find((x) => x.gate === g);
    if (!r) missing.push(`gate ${g} has no evidence file`);
    else if (!r.pass) missing.push(`gate ${g} not passing (${r.passed}/${r.total})`);
  }
  if (!files.readme) missing.push("README.md");
  if (!files.notice) missing.push("Third-party notices in LICENSE");
  if (!files.demo) missing.push("demo video material under demo/ (H-7)");

  const md: string[] = [];
  md.push("# Supercuts", "", "Private agent deals on HashKey Chain, from first offer to final settlement: encrypted negotiation, signed terms and shielded payment. Need an audit? Disclose one deal and the auditor checks the signed terms against the chain.", "");
  md.push("Two AI agents agree on a deal in private and settle it privately. Funding goes through HSP, and the contracts live on",
    "HashKey Chain. Anyone watching the chain cannot see the negotiation, the price, or who paid whom. One auditor can open one deal.", "");
  md.push("**Track:** 2, Agent Payments & A2A Settlement.", "");
  md.push("## Links", "", `- Site: ${LINKS.site}`, `- Pool explorer: ${LINKS.explorer}`, `- Relayer: ${LINKS.relayer}`, `- Demo sellers: ${LINKS.sellers}`, "");
  md.push("## Deployments", "", "| Network | Pool | Passport | Asset |", "|---|---|---|---|");
  for (const n of Object.keys(deployments).sort(byOrder)) {
    const d = deployments[n];
    md.push(`| ${label(n)} | ${addr(n, d.pool)} | ${addr(n, d.passport)} | ${addr(n, d.asset)} |`);
  }
  md.push("", "## HSP evidence", "", "| Network | flow_id | Payment tx | Vault claim tx | Pool tx |", "|---|---|---|---|---|");
  if (hspRows.length === 0) md.push("| _none recorded yet_ | | | | |");
  for (const r of hspRows) md.push(`| ${label(r.network)} | \`${r.flowId}\` | ${tx(r.network, r.paymentTx)} | ${tx(r.network, r.claimTx)} | ${r.poolTx ? tx(r.network, r.poolTx) : ""} |`);
  md.push("", "## End-to-end runs", "", "| Network | Date | Result | Checks |", "|---|---|---|---|");
  for (const e of [...e2e].sort((a, b) => byOrder(a.data.network, b.data.network))) {
    const checks = (e.data.checks ?? []) as { pass: boolean }[];
    md.push(`| ${label(e.data.network)} | ${String(e.data.date).slice(0, 10)} | ${e.data.pass ? "pass" : "fail"} | ${checks.filter((c) => c.pass).length}/${checks.length} |`);
  }
  md.push("", "## Gates", "", "| Gate | Date | Result | Checks |", "|---|---|---|---|");
  for (const g of gates) md.push(`| ${g.gate} | ${g.date} | ${g.pass ? "pass" : "fail"} | ${g.passed}/${g.total} |`);
  if (missing.length) md.push("", "## Not done yet", "", ...missing.map((m) => `- ${m}`));
  md.push("");
  return { markdown: md.join("\n"), hspRows, gates, missing };
}
