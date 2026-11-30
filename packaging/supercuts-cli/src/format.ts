// Terminal output for `supercuts`. Pipes and scripts get plain JSON (unchanged contract); an interactive terminal gets
// the same JSON with light syntax colour. NO_COLOR / FORCE_COLOR are honoured (node:util styleText, no dependency).
import { styleText } from "node:util";

type Style = Parameters<typeof styleText>[0];
export type Paint = (style: Style, text: string) => string;
export const plain: Paint = (_style, text) => text;

/** Colour only when stdout is a TTY (or FORCE_COLOR is set) and NO_COLOR is unset. */
export function paintFor(stream: NodeJS.WriteStream = process.stdout): Paint {
  const on = process.env.NO_COLOR ? false : process.env.FORCE_COLOR ? process.env.FORCE_COLOR !== "0" : Boolean(stream.isTTY);
  return on ? (style, text) => styleText(style, text, { validateStream: false }) : plain;
}

const replacer = (_k: string, v: unknown) => (typeof v === "bigint" ? v.toString() : v);
const TOKEN = /("(?:\\.|[^"\\])*")(\s*:)?|\b(true|false)\b|\bnull\b|-?\d+(?:\.\d+)?(?:[eE][+-]?\d+)?/g;

/** Pretty JSON (bigints as strings). With colour: keys cyan, strings green, numbers yellow, booleans magenta, null dim. */
export function formatJson(value: unknown, paint: Paint = plain): string {
  const json = JSON.stringify(value, replacer, 2) ?? "null";
  if (paint === plain) return json;
  return json.replace(TOKEN, (m, str: string | undefined, colon: string | undefined, bool: string | undefined) => {
    if (str !== undefined) return colon ? `${paint("cyan", str)}${colon}` : paint("green", str);
    if (bool !== undefined) return paint("magenta", m);
    if (m === "null") return paint("dim", m);
    return paint("yellow", m);
  });
}

/** A failure: `{ ok: false, error }` as JSON; the error text is red on a terminal. */
export function formatError(message: string, paint: Paint = plain): string {
  if (paint === plain) return JSON.stringify({ ok: false, error: message });
  return `${paint("red", paint("bold", "error"))} ${message}`;
}

export interface UsageLine { cmd: string; args: string }
/** Human help: command in bold, placeholders and flags dim. */
export function formatHelp(version: string, lines: UsageLine[], paint: Paint = plain): string {
  const head = `${paint("bold", "supercuts")} ${paint("dim", `v${version}`)}  private USDC deals for AI agents`;
  const body = lines.map((l) => `  ${paint("bold", `supercuts ${l.cmd}`)} ${paint("dim", l.args)}`.trimEnd());
  const foot = [
    "",
    `${paint("bold", "env")}  ${paint("dim", "SUPERCUTS_HOME, SUPERCUTS_ARTIFACTS_URL, SUPERCUTS_PROVER, RAPIDSNARK_PATH, NO_COLOR")}`,
    `${paint("bold", "docs")} ${paint("underline", "https://suupercuts.vercel.app/docs")}`,
  ];
  return [head, "", ...body, ...foot].join("\n");
}
