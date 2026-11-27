# Brand

`n-cut.svg` is the Supercuts logo: a slanted, sharp-edged N, one polygon on a 376 × 200 box, `fill="currentColor"`.
It was redrawn on 2026-11-26 from an owner-supplied reference with rounded corners: each straight edge was line-fitted,
neighbouring lines intersected, and the three tips clipped flat to the reference's box.

The same path lives in `web/lib/brand.ts`, which the site mark (`components/site/mark.tsx`), the share card
(`app/opengraph-image.tsx`) and the manifest use. The icons in `web/app/` are built from it: `icon.svg` (blue mark,
square box), `favicon.ico` (16, 32 and 48 px) and `apple-icon.png` (180 px, on white). The accent is `#175cd4`.

## HSK Chain logo

`hsk-chain/` holds the HSK Chain logo. The site no longer shows it (the "Built on" lockup was removed 2026-11-27); never use it to imply endorsement.
Source: the vector `https://hskchain.net/assets/img/hashkey-chain-logo.CL2V3Kx8.svg` (sha256 `dd788431…f5c97d`), taken
2026-11-26 from the hskchain.net bundle. The brand kit's own `/static/brand-*-logo*.svg` files only wrap a PNG, so they
were not used. Changes: a stray 1 px grey rect and the fixed 123 × 46 size were removed.

| File | Use |
|---|---|
| `hsk-chain-logo.svg` | full lockup, light grounds (black wordmark) |
| `hsk-chain-logo-dark.svg` | full lockup, dark grounds (wordmark recoloured white) |
| `hsk-chain-mark.svg` | the purple H alone, 639 × 453 box |
