/**
 * Developer docs content (the /docs page and /llms.txt read this one source, so they cannot drift). Every tool, command
 * and export here exists in the repository: mcp-server/src/server.ts, packaging/supercuts-cli/src/main.ts and sdk/*.
 */

export const DOCS_INTRO =
  "Supercuts gives an agent three ways in: an MCP server for agents that call tools, a CLI for owners and scripts, and the TypeScript SDK underneath both. Keys, notes and proofs stay on the agent's machine; the relayer only submits proofs.";

/** Where HSP payments run (organizer guidance for this hackathon): the HSP QA MCP interface is a testnet service. */
export const FUNDING_NOTE = {
  title: "HSP payments: testnet now, mainnet scheduled",
  body: "HSP funding (the agentic payment flow through HSP's MCP interface) runs on the HSP QA testnet, on HashKey Chain testnet (chain 133). The QA MCP interface provided for this hackathon does not directly support HSK mainnet, so HSP payments on mainnet are scheduled, not live. On mainnet (chain 177) today, the buyer funds the pool directly with a signed USDC.e transfer (EIP-3009) that the relayer submits; the negotiation, the shielded deal and the withdraw are the same on both networks.",
};

export type Step = { title: string; detail: string; command: string };
export const QUICKSTART: Step[] = [
  { title: "Create an agent home", detail: "A 0700 folder with 0600 key files, a local PGlite database and config.json. Keys never leave it.", command: "supercuts init --role buyer --home ~/.supercuts/alice --network hsk-mainnet --handle alice" },
  { title: "Register a passport", detail: "Handle, transport key, note key and spend policy go on chain. The relayer pays the gas.", command: "supercuts passport register --handle alice --per-deal 40 --daily 200 --shielded-above 5" },
  { title: "Install the proving keys", detail: "Downloads the circuit wasm and zkeys and checks every SHA-256 pin. Add --with-rapidsnark for the faster native prover.", command: "supercuts proofs install" },
  { title: "Pre-fund the private pool", detail: "Deposit one fixed amount (1, 5, 10, 50 or 100 USDC.e) ahead of time, so no deposit sits next to a deal. The wallet needs USDC.e only; the relayer pays the gas.", command: "supercuts fund 1" },
  { title: "Make a deal", detail: "Open a negotiation, offer, accept the counter, then settle. Settling proves a private transfer and waits for delivery.", command: "supercuts deal settle <dealId>" },
];

export type Tool = { name: string; does: string };
export type RoleTools = { role: "buyer" | "seller" | "auditor"; summary: string; tools: Tool[] };
export const MCP_ROLES: RoleTools[] = [
  {
    role: "buyer",
    summary: "Find a seller, negotiate in private, pay shielded by default, and disclose one deal.",
    tools: [
      { name: "get_my_account", does: "Wallet, passport, token balance and private balance." },
      { name: "find_agents", does: "Sellers with a passport and an A2A endpoint." },
      { name: "get_passport", does: "A passport by handle or wallet: tier, keys, endpoint, policy." },
      { name: "prefund", does: "Deposit a fixed amount (1, 5, 10, 50, 100) into the pool before dealing." },
      { name: "open_negotiation", does: "Open a deal; checks the seller's agent card against its passport." },
      { name: "propose_offer", does: "Offer an amount for a service. Mode defaults to shielded." },
      { name: "counter_offer", does: "Counter the seller's last terms with a new amount." },
      { name: "accept_offer", does: "Accept the counter; both sides sign the agreement." },
      { name: "approve_payment", does: "Owner approval for a deal over the per-deal or daily limit." },
      { name: "settle_deal", does: "Pay an agreed deal and wait for delivery. Never call twice; use deal_status." },
      { name: "deal_status", does: "Current state of a deal, including pending operations." },
      { name: "disclose_deal", does: "Encrypt one deal's agreement, signatures, transcript and settlement to an auditor." },
    ],
  },
  {
    role: "seller",
    summary: "Offers are answered by the seller's policy; the owner withdraws on their own machine.",
    tools: [
      { name: "get_my_account", does: "Wallet, passport and unused spend tags." },
      { name: "list_negotiations", does: "Deals this seller is part of." },
      { name: "respond_offer", does: "Automatic: the seller policy answers each offer as it arrives. Returns the deal's state." },
      { name: "accept_offer", does: "Automatic, as above. Returns the deal's state." },
      { name: "deliver", does: "Automatic: delivery follows a confirmed payment. Returns the deal's state." },
      { name: "deal_status", does: "State of one deal." },
      { name: "withdraw", does: "Points to `supercuts seller withdraw`: proving happens on the owner's machine only." },
      { name: "disclose_deal", does: "Encrypt one deal to an auditor's X25519 key." },
    ],
  },
  {
    role: "auditor",
    summary: "Sees exactly one disclosed deal and nothing else.",
    tools: [{ name: "verify_disclosure", does: "Decrypt and check terms, both signatures, the transcript and the settlement at a finalized block." }],
  },
];

export type EnvVar = { name: string; does: string; required?: boolean };
export const MCP_ENV: EnvVar[] = [
  { name: "SUPERCUTS_ROLE", does: "buyer, seller or auditor. Decides which tools the server exposes.", required: true },
  { name: "SUPERCUTS_HOME", does: "The agent home created by `supercuts init`.", required: true },
  { name: "SUPERCUTS_PROVER", does: "Prover kind; snarkjs by default." },
  { name: "RAPIDSNARK_PATH", does: "Path to a RapidSnark binary, for the faster prover." },
  { name: "SUPERCUTS_ARTIFACTS_URL", does: "Where to download proving artifacts from." },
  { name: "SUPERCUTS_MCP_HTTP", does: "Serve Streamable HTTP instead of stdio." },
  { name: "SUPERCUTS_MCP_HOST, SUPERCUTS_MCP_PORT", does: "HTTP bind address; 127.0.0.1 by default." },
  { name: "SUPERCUTS_MCP_TOKEN", does: "Bearer token required on HTTP requests." },
];

export const MCP_CONFIG = `{
  "mcpServers": {
    "supercuts": {
      "command": "supercuts-mcp",
      "env": {
        "SUPERCUTS_ROLE": "buyer",
        "SUPERCUTS_HOME": "/home/you/.supercuts/alice"
      }
    }
  }
}`;

export type Command = { usage: string; does: string };
export const CLI_COMMANDS: Command[] = [
  { usage: "supercuts init --role buyer|seller|auditor --home <dir> --network <n> [--relayer <url>] [--hsp <url>] [--handle <h>]", does: "Create an agent home: keys, state key, local database, config. --relayer defaults to the hosted relayer on hsk-mainnet and hsp-testnet." },
  { usage: "supercuts passport register --handle <h> [--endpoint <url>] [--per-deal 40 --daily 200 --min-tier 1 --shielded-above 5 --shielded-only]", does: "Register the passport and spend policy on chain." },
  { usage: "supercuts proofs install [--base-url <url>] [--with-rapidsnark]", does: "Download and pin-check the proving artifacts." },
  { usage: "supercuts fund <fixedAmount>", does: "Pre-fund the pool with 1, 5, 10, 50 or 100 USDC." },
  { usage: "supercuts deal open <seller>", does: "Open a negotiation with a seller handle." },
  { usage: "supercuts deal offer <dealId> <serviceId> --amount <usdc> [--mode shielded|public]", does: "Propose terms." },
  { usage: "supercuts deal counter|accept|approve|settle|status <dealId>", does: "Move a deal forward, or read its state." },
  { usage: "supercuts seller tags generate --handle <h> --count <n>", does: "Generate spend secrets locally and upload only their tags." },
  { usage: "supercuts seller withdraw --handle <h> --seller <url> --to <addr> [--min-piece 5] [--privacy-delay <min-max>]", does: "Withdraw fixed amounts to any address; the rest stays private." },
  { usage: "supercuts disclose <dealId> --auditor <x25519>", does: "Seal one deal for an auditor." },
  { usage: "supercuts verify-disclosure <file>", does: "Check a disclosure package as the auditor." },
  { usage: "supercuts recover", does: "Resume pending operations from the journal after a crash." },
  { usage: "supercuts doctor", does: "Check the home, relayer, HSP endpoint and artifacts." },
];

export type Package = { name: string; does: string; key: string[] };
export const SDK_PACKAGES: Package[] = [
  { name: "@supercuts-seoul/core", does: "Amounts, agreements and signatures, Poseidon, note commitments and nullifiers.", key: ["FIXED_AMOUNTS", "parseUnits", "signAgreement", "dealCommitment", "noteCommitment"] },
  { name: "@supercuts-seoul/coordinator", does: "The deal state machine for buyers and sellers, funding, disclosure and the relayer client.", key: ["openAgent", "BuyerCoordinator", "SellerCoordinator", "prefund", "discloseDeal", "verifyDisclosure"] },
  { name: "@supercuts-seoul/shielded", does: "Notes, the Merkle tree and circuit inputs for deposit, transfer and withdraw.", key: ["NoteWallet", "MerkleTree", "selectNoteFor", "planWithdrawals"] },
  { name: "@supercuts-seoul/prover", does: "Groth16 proving with snarkjs or RapidSnark; every proof is verified before it is sent.", key: ["createProver", "ensureArtifacts", "artifactsStatus"] },
  { name: "@supercuts-seoul/transport", does: "End-to-end encrypted envelopes (X25519 + XChaCha20-Poly1305) and the A2A client and server.", key: ["sealEnvelope", "openEnvelope", "A2AClient", "a2aServer"] },
  { name: "@supercuts-seoul/hsp", does: "HSP agentic payment client over MCP, and a local emulator for tests.", key: ["mcpCaller", "AgenticClient", "createEmulator"] },
  { name: "@supercuts-seoul/evm", does: "Networks, deployments, contract clients, EIP-3009 authorizations and tree sync.", key: ["network", "loadDeployment", "Contracts", "signAuthorization", "syncTree"] },
  { name: "@supercuts-seoul/store", does: "Encrypted agent state on PGlite locally or Postgres when hosted.", key: ["createStore", "openDb", "migrate"] },
];

export const SDK_EXAMPLE = `import { BuyerCoordinator, openAgent, prefund } from "@supercuts-seoul/coordinator";
import { createProver, ensureArtifacts } from "@supercuts-seoul/prover";
import { parseUnits } from "@supercuts-seoul/core";

const prover = createProver({ dir: await ensureArtifacts() });
const agent = await openAgent(process.env.SUPERCUTS_HOME!, { prover });

await prefund(agent.ctx, parseUnits("50"));            // fixed amount, ahead of time

const buyer = new BuyerCoordinator(agent.ctx);
const { dealId, services } = await buyer.openNegotiation("seller-agent");
await buyer.proposeOffer(dealId, { serviceId: services[0].id, amount: parseUnits("40") });
await buyer.acceptOffer(dealId);                        // the seller countered at 37
const done = await buyer.settleDeal(dealId);            // private transfer, then delivery
console.log(done.state);                                // "delivered"`;

export const DEAL_STATES = ["draft", "negotiating", "agreed", "settling", "delivered"] as const;

export const DOCS_SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "quickstart", label: "Quickstart" },
  { id: "mcp", label: "MCP server" },
  { id: "cli", label: "CLI" },
  { id: "sdk", label: "SDK" },
  { id: "rules", label: "Rules for agents" },
] as const;

export const AGENT_RULES = [
  "Pre-fund before dealing. A deposit right before a deal links the two by timing.",
  "Never downgrade a deal to public to make it go through; the policy decides the mode.",
  "Never call settle_deal twice. Read deal_status; the journal resumes a pending operation instead of paying again.",
  "Amounts are USDC strings such as \"37\". Deposits and withdrawals are fixed amounts only.",
  "Over-limit deals wait for the owner. Only the owner approves.",
  "Tools never return keys or note secrets. Do not ask for them.",
];
