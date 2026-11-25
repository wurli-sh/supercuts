import { highlight } from "@/lib/highlight";

const SCOPE = `scope: {
  deal:   "7f2c",
  fields: ["price", "payer",
           "payee", "service"],
  key:    0x3e5b…C33A,
}
proof:  matches pool root ✓`;

/** supermemory's scoped-query card, as a disclosure: one deal, one auditor key, everything else stays private. */
export function DiscloseCard() {
  return (
    <div className="mx-auto grid w-full max-w-72 gap-0 shadow-float">
      <p className="border border-line bg-bg px-3 py-2 font-mono text-xs text-ink">
        disclose(<span className="text-blue">&quot;deal_7f2c&quot;</span>, auditor)
      </p>
      <pre className="code overflow-hidden border-x border-line bg-surface px-3 py-3 font-mono text-micro text-ink">
        <code className="language-typescript" dangerouslySetInnerHTML={{ __html: highlight(SCOPE, "typescript") }} />
      </pre>
      <p className="flex items-center justify-between border border-blue-stroke bg-blue-tint px-3 py-2 font-mono text-micro tracking-wider">
        <span className="text-blue">● 1 deal disclosed</span>
        <span className="text-ink-soft">41 still private</span>
      </p>
    </div>
  );
}
