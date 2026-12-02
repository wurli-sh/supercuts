import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";
import { LOGO_PATH } from "@/lib/brand";

const HEADLINE = "Private deals between agents";
export const alt = `Supercuts. ${HEADLINE}. Two agents connected by an end-to-end encrypted channel.`;
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

const INK = "#091120";
const OUTLINE = "#646c79";
const BLUE = "#175cd4";
const GRID_STEP = 5;

const GRID = [
  ...Array.from({ length: size.width / GRID_STEP }, (_, i) => `M${i * GRID_STEP} 0V${size.height}`),
  ...Array.from({ length: size.height / GRID_STEP }, (_, i) => `M0 ${i * GRID_STEP}H${size.width}`),
].join(" ");

function agent(x: number) {
  return (
    <g transform={`translate(${x} 166) scale(1.25)`} stroke={OUTLINE} strokeWidth="1.15" strokeLinejoin="round">
      <path d="M0 28 52 56V110L0 82Z" fill="#f1f2f4" />
      <path d="M52 56 104 28V82L52 110Z" fill="#ececee" />
      <path d="M0 28 52 0 104 28 52 56Z" fill="white" />
      <path d="M0 71 52 99 104 71" fill="none" strokeWidth=".8" />
      <path d="M11 47 30 57V66L11 56Z" fill={BLUE} stroke="none" />
    </g>
  );
}

export default async function Image() {
  const [sans, mono] = await Promise.all([
    readFile(join(process.cwd(), "assets/og/SpaceGrotesk-Medium.woff")),
    readFile(join(process.cwd(), "assets/og/GeistMono-Regular.woff")),
  ]);
  return new ImageResponse(
    (
      <div style={{ position: "relative", display: "flex", width: "100%", height: "100%", background: "white" }}>
        <svg width={size.width} height={size.height} viewBox={`0 0 ${size.width} ${size.height}`} style={{ position: "absolute", top: 0, left: 0 }}>
          <path d="M445 235H755" fill="none" stroke={OUTLINE} strokeWidth="1.25" strokeDasharray="3 6" />
          {agent(315)}
          {agent(755)}
          <rect x="570" y="205" width="60" height="60" fill={BLUE} />
          <path d={LOGO_PATH} transform="translate(580.26 224.5) scale(.105)" fill="white" />
          <path d="M600 265V287" fill="none" stroke={BLUE} strokeWidth="1.25" />
          <rect x="481" y="287" width="238" height="34" fill="white" stroke={BLUE} strokeWidth="1.25" />
          <path d={GRID} fill="none" stroke={INK} strokeWidth="1" opacity=".035" />
        </svg>
        <div style={{ position: "absolute", top: 287, left: 0, width: "100%", height: 34, display: "flex", alignItems: "center", justifyContent: "center", color: BLUE, fontFamily: "Geist Mono", fontSize: 17 }}>
          End-to-end encrypted
        </div>
        <div style={{ position: "absolute", top: 369, left: 0, width: "100%", display: "flex", justifyContent: "center", color: INK, fontFamily: "Space Grotesk", fontWeight: 500, fontSize: 58, letterSpacing: -2.5 }}>
          {HEADLINE}
        </div>
      </div>
    ),
    {
      ...size,
      fonts: [
        { name: "Space Grotesk", data: sans, weight: 500 },
        { name: "Geist Mono", data: mono, weight: 400 },
      ],
    },
  );
}
