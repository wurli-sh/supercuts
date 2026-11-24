# X (Twitter) visuals

The X account's header and first posts. Roof has no social pipeline (only finished 1200×630 share images), so this one
is built here. Art is a native render from Toolcraft's polar-signals app; text is laid over it by HTML templates rendered
with agent-browser (D-33). Nothing here posts anything.

## Outputs (`out/`)

| File | Size | What |
|---|---|---|
| `header-1500x500.png` | 1500×500 | Profile header. Text sits centre-right because X puts the avatar bottom-left. |
| `post-launch-1600x900.png` | 1600×900 | "Private deals between agents", live on testnet, HashKey Chain / USDC / HSP. |
| `post-shielded-vs-public-1600x900.png` | 1600×900 | One deal two ways: redacted price, payer and payee next to the public values. |
| `post-explorer-1600x900.png` | 1600×900 | Live testnet totals and three ledger rows, read from the explorer API at render time; block and time are printed. |
| `render-record.json` | | When each file was rendered, from which API, with which fonts. |

X shows posts at 16:9; 1600×900 stays sharp on large screens. Avatar: none until the logo exists (D-35).

## Render

```sh
node brand/x/render.mjs                    # explorer numbers from https://supercuts-seoul-web.vercel.app
node brand/x/render.mjs --api <base url>   # or a local server, e.g. http://localhost:3300
```

The script refuses to render the explorer post if the API fails, and checks that Onest loaded in every template.

## Art (`art/`, `toolcraft/`)

| Art | Settings imported | Settings exported by the app |
|---|---|---|
| `polar-post-light.png` 4096×2304 | `toolcraft/polar-post-light.json` | `toolcraft/polar-post-light.exported.json` |
| `polar-post-night.png` 4096×2304 | `toolcraft/polar-post-night.json` | `toolcraft/polar-post-night.exported.json` |
| `polar-header-light.png` 4096×2304 (templates crop a centred 3:1 band) | `toolcraft/polar-header-light.json` | `…exported.json` |
| `polar-header-night.png` 4096×2304 | `toolcraft/polar-header-night.json` | `…exported.json` |

- **Source:** Toolcraft (Pixel Point, MIT) polar-signals "Flame" app, the local library copy at
  `/home/probin-sir/Documents/conclaive-tihar/tools/exports/toolcraft/apps/polar-signals`, used read-only.
  Run: `PATH="$HOME/.nvm/versions/node/v22.22.1/bin:$PATH" pnpm --dir <that app> dev`.
- **Palette (wotta, D-35):**
  - Light: core `#2C5CC5`, middle `#4674D2`, edge `#DCE7FF` on `#F3F6FF`.
  - Night: core `#4674D2`, middle `#2C5CC5`, edge `#1C2540` on `#121419`, so the bars fade into the charcoal.
- **Shape:** 50 columns, depth 10, centre layout, noise 20% (posts); 90 columns, depth 14 (headers). Export 4k PNG.
- **How it was driven:**
  - agent-browser opened the app and pressed Import Settings.
  - The app builds its file input on the fly and opens a native chooser, so the session patched `HTMLInputElement.click` in its own page to keep the input in the DOM and upload into it.
  - Export PNG and Export Settings were clicked with `agent-browser download`. The app itself was not changed.
- **Not reproducible pixel for pixel.** The app has no seed (it uses `Math.random`), so each export is a new bar field.
  The PNGs here are the record. Re-exporting gives the same style, not the same image.
- The app rejected a custom 3:1 canvas on import, so the headers are 16:9 exports cropped by CSS (`background-size: cover`).

## Templates (`templates/`)

- **Shared stylesheet:** `base.css` holds wotta tokens, Onest + Geist Mono from `web/public/fonts`, and the logos from `web/public/icons` (crypto-icons; see `docs/friction.md`).
- **One HTML file per asset:** `post-explorer.html` has `{{PLACEHOLDERS}}` that `render.mjs` fills.

## Copy rules

- Plain language.
- No claim beyond the evidence: say "live on testnet" until mainnet G1 passes.
- Label testnet numbers as testnet.
- No logo or placeholder mark until the logo is chosen; then re-render everything here and `web/public/og.png`.
