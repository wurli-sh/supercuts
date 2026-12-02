import { describe, expect, it } from "vitest";
import { freshCache } from "../lib/fresh-cache";

describe("freshCache", () => {
  it("serves a cached value only within the ttl, then reloads", async () => {
    let t = 0;
    let loads = 0;
    const get = freshCache<number>(15_000, () => t);
    const load = async () => ++loads;
    expect(await get("a", load)).toBe(1);
    t = 14_999;
    expect(await get("a", load)).toBe(1);
    t = 15_000;
    expect(await get("a", load)).toBe(2);
  });

  it("keeps keys apart", async () => {
    const get = freshCache<string>(15_000, () => 0);
    expect(await get("x", async () => "x")).toBe("x");
    expect(await get("y", async () => "y")).toBe("y");
  });

  it("shares one load between concurrent callers", async () => {
    let loads = 0;
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const get = freshCache<number>(15_000, () => 0);
    const load = async () => {
      loads++;
      await gate;
      return 7;
    };
    const both = Promise.all([get("a", load), get("a", load)]);
    release();
    expect(await both).toEqual([7, 7]);
    expect(loads).toBe(1);
  });

  it("does not cache a failed load", async () => {
    const get = freshCache<number>(15_000, () => 0);
    await expect(get("a", async () => Promise.reject(new Error("rpc down")))).rejects.toThrow("rpc down");
    expect(await get("a", async () => 3)).toBe(3);
  });
});
