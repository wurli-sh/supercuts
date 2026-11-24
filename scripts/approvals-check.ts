// pnpm approvals:check: validates config/approvals.json (H-0). Exit 1 if missing or malformed.
import { loadApprovals, out } from "./lib/ops.ts";

const r = loadApprovals();
out(r.ok ? { ok: true, approvals: r.approvals } : { ok: false, errors: r.errors, example: {
  mainnetDeploy: true, publishProvingKeyRelease: true, provisionHosting: true, deployLanding: true, maxMainnetSpendUsdc: 20, maxMainnetGasHsk: 0.3,
} }, r.ok);
