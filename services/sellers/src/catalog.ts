// Fixed demo catalogs. Deliverables are deterministic generated artifacts; no LLM involved.
import { createHash } from "node:crypto";
import { parseUnits } from "@supercuts-seoul/core";
import type { CatalogItem } from "@supercuts-seoul/coordinator";

const report = (kind: string) => (dealId: string) => ({
  kind, dealId, generatedAt: "deterministic", digest: createHash("sha256").update(`${kind}|${dealId}`).digest("hex"),
  body: `${kind} for deal ${dealId}: this artifact is generated deterministically by the demo seller.`,
});
export const CATALOGS: Record<string, CatalogItem[]> = {
  nova: [
    { id: "market-brief", name: "Market brief", description: "A one-page market brief on a named sector.", deliverable: "json report", price: parseUnits("37"), artifact: report("market-brief") },
    { id: "deep-dive", name: "Deep dive", description: "A long-form sector analysis.", deliverable: "json report", price: parseUnits("45"), artifact: report("deep-dive") },
  ],
  pixel: [
    { id: "logo-pack", name: "Logo pack", description: "Three generated logo variants as SVG text.", deliverable: "svg bundle", price: parseUnits("3.7"), artifact: report("logo-pack") },
    { id: "icon", name: "Icon", description: "One generated icon as SVG text.", deliverable: "svg", price: parseUnits("3"), artifact: report("icon") },
    // D-43: the 1.0 mainnet demo deal (M1); 1 is a fixed withdraw piece, so the deal recycles back to the buyer
    { id: "sticker", name: "Sticker", description: "One generated sticker as SVG text.", deliverable: "svg", price: parseUnits("1"), artifact: report("sticker") },
  ],
  ghost: [
    { id: "anything", name: "Anything", description: "An unverified seller used for the refusal demo.", deliverable: "text", price: parseUnits("1"), artifact: report("anything") },
  ],
};
