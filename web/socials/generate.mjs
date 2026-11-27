// Rebuild the social avatar from the site's original vector mark. No generated media or fonts.
import { mkdir, mkdtemp, readFile, realpath, rm, writeFile } from "node:fs/promises";
import { execFileSync } from "node:child_process";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { LOGO_PATH } from "../lib/brand.ts";

// Use the renderer already installed with Next.js.
const require = createRequire(import.meta.resolve("next/package.json"));
const sharp = require("sharp");
const directory = new URL("./", import.meta.url);
const css = await readFile(new URL("../app/globals.css", import.meta.url), "utf8");
const blue = css.match(/--color-blue:\s*(#[\da-f]{6})\s*;/i)?.[1];
if (!blue) throw new Error("Missing hero button blue token in globals.css");
const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024" role="img" aria-labelledby="title desc">
  <title id="title">Supercuts social avatar</title>
  <desc id="desc">The white Supercuts mark over a bright blue glow fading into near-black edges.</desc>
  <defs>
    <!-- The hero primary button: bg-blue with the .gloss overlay from globals.css. -->
    <linearGradient id="button-gloss" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#ffffff" stop-opacity="0.16"/>
      <stop offset="0.45" stop-color="#ffffff" stop-opacity="0"/>
      <stop offset="1" stop-color="#000000" stop-opacity="0.08"/>
    </linearGradient>
    <radialGradient id="blue-vignette" cx="48%" cy="53%" r="65%">
      <stop offset="0" stop-color="#090b0e" stop-opacity="0"/>
      <stop offset="0.34" stop-color="#090b0e" stop-opacity="0"/>
      <stop offset="0.65" stop-color="#090b0e" stop-opacity="0.50"/>
      <stop offset="0.90" stop-color="#090b0e" stop-opacity="0.94"/>
      <stop offset="1" stop-color="#090b0e" stop-opacity="0.98"/>
    </radialGradient>
  </defs>
  <rect width="1024" height="1024" fill="${blue}"/>
  <rect width="1024" height="1024" fill="url(#button-gloss)"/>
  <rect width="1024" height="1024" fill="url(#blue-vignette)"/>
  <g transform="translate(194.28 343) scale(1.69)" fill="#ffffff">
    <path d="${LOGO_PATH}"/>
  </g>
</svg>
`;
// The shared finish accepts MP4 only. Apply it once to a single-frame lossless input,
// then extract that finished frame; leave the editable SVG free of raster effects.
const shared = resolve(process.env.SUPERCUTS_SHARED ?? "/home/probin-sir/Documents/conclaive-tihar/productions/shared");
const work = await mkdtemp(join(tmpdir(), "supercuts-avatar-"));
let png;
try {
  const clean = join(work, "clean.png");
  const source = join(work, "source.mp4");
  const masked = join(work, "masked.mp4");
  const finished = join(work, "finished.png");
  await sharp(Buffer.from(svg)).png().toFile(clean);
  const run = (command, args) => execFileSync(command, args, { stdio: "pipe" });
  run("ffmpeg", ["-v", "error", "-y", "-framerate", "30", "-i", clean,
    "-frames:v", "1", "-c:v", "libx264", "-crf", "0", "-pix_fmt", "yuv444p", source]);
  run("python3", [await realpath(join(shared, "final_mask.py")), source, masked,
    "--style", join(shared, "styles/supercuts-product/style.json")]);
  run("ffmpeg", ["-v", "error", "-y", "-i", masked, "-frames:v", "1", finished]);
  png = await sharp(finished).png({ compressionLevel: 9 }).toBuffer();
} finally {
  await rm(work, { recursive: true, force: true });
}
const files = [["supercuts-avatar.svg", Buffer.from(svg)], ["supercuts-avatar.png", png]];

if (process.argv.includes("--check")) {
  for (const [name, expected] of files) {
    const actual = await readFile(new URL(name, directory));
    if (!actual.equals(expected)) throw new Error(`${name} differs from its source; run node web/socials/generate.mjs`);
  }
  const metadata = await sharp(png).metadata();
  if (metadata.width !== 1024 || metadata.height !== 1024) throw new Error("Avatar must be 1024 × 1024");
  console.log("Social avatar verified: SVG matches the site mark, PNG matches the shared CRT finish, 1024 × 1024.");
} else {
  await mkdir(directory, { recursive: true });
  for (const [name, buffer] of files) await writeFile(new URL(name, directory), buffer);
  console.log(`Wrote SVG and 1024 × 1024 PNG to ${fileURLToPath(directory)}`);
}
