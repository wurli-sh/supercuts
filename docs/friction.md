# Friction and placeholders

Things that are knowingly temporary or that slowed the build down, so they are not forgotten before submission.

## Placeholders and third-party assets (D-35)

| What | Where | Status |
|---|---|---|
| Logo | nav, footer, OG image | No logo and no placeholder: the name is plain text until the logo is chosen. Then re-render `web/public/og.png` (`pnpm --filter @supercuts/web og`) and the X assets in `brand/x/`. |
| HashKey Chain and USDC logos | `web/public/icons/{hashkey,usdc}.svg` | From GMWalletApp/crypto-icons `assets/networks/branded/hashkey.svg` and `assets/tokens/branded/usdc.svg` (fetched 2026-11-24, plain paths, no scripts). The repo has no LICENSE file; its README states MIT and says the icons are synced from web3icons (MIT). Logos remain their owners' marks. |
| Fonts | `web/public/fonts/` | Onest VF and Geist Mono VF, each with its OFL licence alongside. |

The roof art (`glow.webp`, `ledger.webp`) and the roof fonts were removed with the restyle.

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
