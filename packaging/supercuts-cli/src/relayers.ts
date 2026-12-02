// Public relayers for the hosted networks (docs/runbook.md, Hosting). Other networks need --relayer.
const HOSTED: Record<string, string> = {
  "hsk-mainnet": "https://supercuts-seoul-relayer-mainnet.onrender.com",
  "hsp-testnet": "https://supercuts-seoul-relayer.onrender.com",
};

export function relayerFor(network: string, explicit?: string): string {
  const url = explicit ?? HOSTED[network];
  if (!url) throw new Error(`--relayer <url> is required for network "${network}" (no hosted relayer)`);
  return url;
}
