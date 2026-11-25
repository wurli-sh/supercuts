// HSP traffic must leave from the static-IP host when HSP_PROXY_URL is set (HSP allowlists one fixed IP, not a range).
import { createServer, request, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { hspFetch } from "../src/index.ts";

const listen = (s: Server) => new Promise<string>((ok) => s.listen(0, "127.0.0.1", () => ok(`http://127.0.0.1:${(s.address() as AddressInfo).port}`)));
const target = createServer((_req, res) => res.end("hello"));
const seen: string[] = [];
// Minimal forward proxy for plain HTTP (absolute-form request target).
const proxy = createServer((req, res) => {
  seen.push(req.url ?? "");
  const up = request(req.url!, { method: req.method, headers: req.headers }, (r) => { res.writeHead(r.statusCode ?? 502, r.headers); r.pipe(res); });
  req.pipe(up);
});
let targetUrl = "";
let proxyUrl = "";
beforeAll(async () => { targetUrl = await listen(target); proxyUrl = await listen(proxy); });
afterAll(() => { target.close(); proxy.close(); });

describe("hspFetch", () => {
  it("returns undefined without a proxy, so the SDK uses its default fetch", () => {
    expect(hspFetch(undefined)).toBeUndefined();
    expect(hspFetch("")).toBeUndefined();
  });

  it("sends every request through the proxy when one is set", async () => {
    const f = hspFetch(proxyUrl)!;
    const r = await f(`${targetUrl}/mcp`, { method: "GET" });
    expect(await r.text()).toBe("hello");
    expect(seen).toContain(`${targetUrl}/mcp`);
  });

  it("rejects a proxy URL that is not http(s)", () => {
    expect(() => hspFetch("socks5://127.0.0.1:1080")).toThrow(/HSP_PROXY_URL/);
  });
});
