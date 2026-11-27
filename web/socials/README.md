# Social assets

`supercuts-avatar.png` is the upload-ready 1024 × 1024 social avatar. `supercuts-avatar.svg` is its editable vector source.
Both use the existing Supercuts mark in white, with a bright blue centre fading to near-black edges. The mark fits inside
a circular profile crop. The background matches the hero primary button: `--color-blue` (`#175cd4`), with the `.gloss`
overlay (16% white at the top, transparent at 45%, 8% black at the bottom), followed by the dark edge vignette.

The mark comes from `web/lib/brand.ts`. The background is a deterministic SVG radial gradient, with no external media
or fonts. The SVG stays clean and editable. The PNG receives the shared `final_mask.py` finish through a single-frame
MP4, using `styles/supercuts-product/style.json`: 1.5% scanlines, 0.6% grille, grain strength 2, no blur or bloom.
FFmpeg extracts the finished frame and Next.js's installed Sharp renderer writes the PNG.

From the repository root, rebuild with `node web/socials/generate.mjs`. Verify both files with
`node web/socials/generate.mjs --check`.

Requires FFmpeg, Python 3 and the local shared render tools at
`/home/probin-sir/Documents/conclaive-tihar/productions/shared` (override with `SUPERCUTS_SHARED`).
