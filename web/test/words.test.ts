import { describe, expect, it } from "vitest";
import { numberWords } from "../lib/words";

describe("numberWords", () => {
  it("spells numbers in sentence case", () => {
    expect(numberWords(0)).toBe("Zero");
    expect(numberWords(1)).toBe("One");
    expect(numberWords(9)).toBe("Nine");
    expect(numberWords(19)).toBe("Nineteen");
  });
  it("hyphenates tens", () => {
    expect(numberWords(20)).toBe("Twenty");
    expect(numberWords(42)).toBe("Forty-two");
  });
  it("handles hundreds and thousands", () => {
    expect(numberWords(305)).toBe("Three hundred five");
    expect(numberWords(1200)).toBe("One thousand two hundred");
  });
  it("lower-cases on request", () => {
    expect(numberWords(2, false)).toBe("two");
    expect(numberWords(42, false)).toBe("forty-two");
  });
  it("falls back to digits outside the range", () => {
    expect(numberWords(1_000_000)).toBe("1,000,000");
    expect(numberWords(-1)).toBe("-1");
  });
});
