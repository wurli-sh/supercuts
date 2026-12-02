# Brand

`n-cut.svg` is the Supercuts logo: a slanted, sharp-edged N, one polygon on a 376 × 200 box, `fill="currentColor"`.
It was redrawn on 2026-11-26 from an owner-supplied reference with rounded corners: each straight edge was line-fitted,
neighbouring lines intersected, and the three tips clipped flat to the reference's box.

The site mark (`web/components/site/mark.tsx`) and share card (`web/app/opengraph-image.tsx`) use the path in
`web/lib/brand.ts`. The icons in `web/app/` are built from it: `icon.svg` (blue mark, square box), `favicon.ico`
(16, 32 and 48 px) and `apple-icon.png` (180 px, on white). The manifest uses `icon.svg` and blue app icons at
192 and 512 px. The 512 px icon also supports platform masking.
The accent is `#175cd4`.
