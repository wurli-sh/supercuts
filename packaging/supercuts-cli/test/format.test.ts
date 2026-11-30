import { stripVTControlCharacters } from "node:util";
import { describe, expect, it } from "vitest";
import { formatError, formatHelp, formatJson, paintFor, plain, type Paint } from "../src/format.ts";

const colour: Paint = (style, text) => `<${String(style)}>${text}</>`;
const tty = { isTTY: true } as NodeJS.WriteStream;
const pipe = { isTTY: false } as NodeJS.WriteStream;

describe("formatJson", () => {
  const value = { a: "x", n: 1.5, big: 10n ** 20n, ok: true, none: null, list: [-2, "y:z"] };

  it("is plain, parseable JSON without colour (bigints as strings)", () => {
    const out = formatJson(value);
    expect(JSON.parse(out)).toEqual({ a: "x", n: 1.5, big: "100000000000000000000", ok: true, none: null, list: [-2, "y:z"] });
    expect(out).toBe(JSON.stringify(JSON.parse(out), null, 2));
  });

  it("colours keys, strings, numbers, booleans and null, and stays the same JSON underneath", () => {
    const out = formatJson(value, colour);
    expect(out).toContain('<cyan>"a"</>: <green>"x"</>');
    expect(out).toContain("<yellow>1.5</>");
    expect(out).toContain("<yellow>-2</>");
    expect(out).toContain("<magenta>true</>");
    expect(out).toContain("<dim>null</>");
    expect(out).toContain('<green>"y:z"</>');
    expect(JSON.parse(out.replace(/<\/?[a-z]*>/g, ""))).toEqual(JSON.parse(formatJson(value)));
  });

  it("does not colour digits inside strings", () => {
    expect(formatJson({ tx: "0xabc123" }, colour)).toContain('<green>"0xabc123"</>');
  });
});

describe("formatError", () => {
  it("keeps the JSON contract when plain", () => {
    expect(JSON.parse(formatError("boom"))).toEqual({ ok: false, error: "boom" });
  });
  it("is a red one-liner on a terminal", () => {
    expect(formatError("boom", colour)).toBe("<red><bold>error</></> boom");
  });
});

describe("paintFor", () => {
  const env = { ...process.env };
  const reset = () => { process.env = { ...env }; delete process.env.NO_COLOR; delete process.env.FORCE_COLOR; };

  it("colours a TTY and not a pipe", () => {
    reset();
    expect(paintFor(tty)("red", "x")).not.toBe("x");
    expect(paintFor(pipe)("red", "x")).toBe("x");
  });
  it("honours NO_COLOR and FORCE_COLOR", () => {
    reset();
    process.env.NO_COLOR = "1";
    expect(paintFor(tty)("red", "x")).toBe("x");
    reset();
    process.env.FORCE_COLOR = "1";
    expect(stripVTControlCharacters(paintFor(pipe)("red", "x"))).toBe("x");
    expect(paintFor(pipe)("red", "x")).not.toBe("x");
    process.env = env;
  });
});

describe("formatHelp", () => {
  it("lists every command with its version", () => {
    const out = formatHelp("0.1.0", [{ cmd: "init", args: "--role buyer" }, { cmd: "doctor", args: "" }], plain);
    expect(out).toContain("supercuts v0.1.0");
    expect(out).toContain("  supercuts init --role buyer");
    expect(out).toMatch(/ {2}supercuts doctor$/m);
  });
});
