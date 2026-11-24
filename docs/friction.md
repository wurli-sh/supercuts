# Friction and placeholders

Things that are knowingly temporary or that slowed the build down, so they are not forgotten before submission.

## Placeholders to replace (plan P3.2)

| What | Where | Why it is a placeholder | Replace with |
|---|---|---|---|
| Hero and developer-section glow | `web/public/art/glow.webp` | Reused from roof, as the plan allows | A Supercuts image in the same style |
| `ledger.webp` | `web/public/art/ledger.webp` | Copied from roof, not used by any page yet | Remove, or a Supercuts image |
| Wordmark | `web/components/public/brand-mark.tsx` | Text in the brand face plus a split dot; no logo chosen yet | The chosen concept from `design/logo-concepts/` |
| OG image | `web/public/og.png` from `web/scripts/og.html` | Uses the placeholder wordmark | Re-render with `pnpm --filter @supercuts/web og` after the logo is chosen |

## Friction met while building Phase 3

- **HSK testnet `eth_getLogs` caps ranges** at about 5,000 blocks ("block range too large" for 10,000). The explorer reads in
  5,000-block chunks.
- **Node's happy eyeballs vs `testnet.hsk.xyz`:** 3 IPv6 + 3 IPv4 Cloudflare addresses; with 250 ms per attempt every attempt
  can time out from the dev machine (`ETIMEDOUT` in ~800 ms) while curl works. The explorer sets the per-attempt timeout to
  1.5 s (`web/lib/chain.ts`).
- **The HSK testnet explorer** (`testnet-explorer.hsk.xyz`, per the HashKey docs) does not resolve, so testnet hashes are
  shown unlinked. `hashkey.blockscout.com` redirects to `hsk.blockscout.com` (mainnet).
- **Reduced motion and hydration:** motion's `useReducedMotion` reads the preference on the first client render, which made
  the hero demo's first render differ from the server HTML for reduced-motion visitors (React #418). Replaced with a
  `useSyncExternalStore` hook; the e2e now checks page errors under reduced motion.
