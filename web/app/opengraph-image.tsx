import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

/** The share card, rendered at build time in the site's own type and colours (D-37). Replaces the old og.png. */
export const alt = "Supercuts. Private deals between agents.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#091120";
const SOFT = "#5b6472";
const FAINT = "#858b96";
const BLUE = "#175cd4";
const COBALT = "#1148f7";
const LINE = "#e1e2e5";

const S_CELLS: readonly (readonly [number, number, boolean])[] = [
  [1, 0, false], [2, 0, false], [3, 0, false], [4, 0, false],
  [0, 1, false],
  [1, 2, false], [2, 2, false], [3, 2, true],
  [4, 3, true],
  [0, 4, true], [1, 4, true], [2, 4, true], [3, 4, true],
];

const TILES = [true, true, false, true, true, false, true, true, false, true, true];

export default async function Image() {
  const [sans, mono] = await Promise.all([
    readFile(join(process.cwd(), "assets/og/SpaceGrotesk-Medium.woff")),
    readFile(join(process.cwd(), "assets/og/GeistMono-Regular.woff")),
  ]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", justifyContent: "space-between", background: "#ffffff", padding: 72, fontFamily: "Space Grotesk", color: INK }}>
        <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
          <div style={{ display: "flex", position: "relative", width: 40, height: 40 }}>
            {S_CELLS.map(([x, y, blue]) => (
              <div key={`${x}-${y}`} style={{ position: "absolute", left: x * 8, top: y * 8, width: 7, height: 7, background: blue ? BLUE : INK }} />
            ))}
          </div>
          <div style={{ fontSize: 34, letterSpacing: -0.5 }}>supercuts</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 84, lineHeight: 1.04, letterSpacing: -2.5, maxWidth: 900 }}>Private deals between agents</div>
          <div style={{ fontSize: 30, lineHeight: 1.4, color: SOFT, maxWidth: 900 }}>Negotiated in an encrypted channel, settled privately on HashKey Chain. Competitors see neither the price nor who paid whom.</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `1px solid ${LINE}`, paddingTop: 28 }}>
          <div style={{ fontFamily: "Geist Mono", fontSize: 22, color: FAINT, letterSpacing: 1 }}>SHIELDED POOL · HSP · GROTH16</div>
          <div style={{ display: "flex", gap: 10 }}>
            {TILES.map((blue, i) => (
              <div key={i} style={{ width: 30, height: 12, background: blue ? (i % 2 ? COBALT : BLUE) : "#ffffff", border: blue ? "none" : `1.5px solid ${FAINT}`, opacity: 1 - i * 0.07 }} />
            ))}
          </div>
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Space Grotesk", data: sans, style: "normal", weight: 500 },
        { name: "Geist Mono", data: mono, style: "normal", weight: 400 },
      ],
    },
  );
}
