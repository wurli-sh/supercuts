# Friction and placeholders

Things that are knowingly temporary or that slowed the build down, so they are not forgotten before submission.

## Placeholders and third-party assets (D-37)

| What | Where | Status |
|---|---|---|
| Logo | nav, footer, closing CTA, OG image, favicons, manifest | The sharp slanted N in accent blue (2026-11-26), one path in `web/lib/brand.ts` (`web/public/brand/n-cut.svg`). Icons: `web/app/icon.svg`, `favicon.ico`, `apple-icon.png`. Replaces the blue accent square; the other logo concepts were removed. |
| Chain and token logos | explorer amounts | USDC uses GMWalletApp/crypto-icons (`web/public/icons/usdc.svg`); other chain and token logos were removed with D-37. |
| Fonts | `web/public/fonts/`, `web/assets/og/` | Space Grotesk VF (site) and Geist Mono VF, plus static WOFF cuts for the OG image, each with its OFL licence alongside. Onest was removed. |

The roof art (`glow.webp`, `ledger.webp`), the roof fonts and the wotta-era icons were removed with the restyles.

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
