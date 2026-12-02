import { describe, expect, it } from "vitest";
import { relayerFor } from "../src/relayers.ts";

describe("relayerFor", () => {
  it("uses an explicit --relayer", () => {
    expect(relayerFor("hsk-mainnet", "http://127.0.0.1:8787")).toBe("http://127.0.0.1:8787");
  });

  it("falls back to the hosted relayer on hosted networks", () => {
    expect(relayerFor("hsk-mainnet")).toBe("https://supercuts-seoul-relayer-mainnet.onrender.com");
    expect(relayerFor("hsp-testnet")).toBe("https://supercuts-seoul-relayer.onrender.com");
  });

  it("asks for --relayer on networks without a hosted relayer", () => {
    for (const n of ["local", "hsk-testnet"]) expect(() => relayerFor(n)).toThrow(`--relayer <url> is required for network "${n}"`);
  });
});
