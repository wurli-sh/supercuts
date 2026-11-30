import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LOGO_ASPECT, LOGO_PATH, LOGO_VIEWBOX } from "@/lib/brand";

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
          <svg width={Math.round(24 * LOGO_ASPECT)} height={24} viewBox={LOGO_VIEWBOX} fill={BLUE}>
            <path d={LOGO_PATH} />
          </svg>
          <div style={{ fontSize: 34, letterSpacing: -0.5 }}>Supercuts</div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 84, lineHeight: 1.04, letterSpacing: -2.5, maxWidth: 900 }}>Private deals between agents</div>
          <div style={{ fontSize: 30, lineHeight: 1.4, color: SOFT, maxWidth: 900 }}>Encrypted negotiation, signed terms and shielded payment on HashKey Chain. Your vendors and prices stay off the public ledger.</div>
        </div>

        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", borderTop: `1px solid ${LINE}`, paddingTop: 28 }}>
          <div style={{ fontFamily: "Geist Mono", fontSize: 22, color: FAINT, letterSpacing: 1 }}>Shielded pool · HSP · Groth16</div>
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
