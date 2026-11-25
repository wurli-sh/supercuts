// Local HTTP fixture server for the installer: serves a folder with Range support; can cut a response short once.
import { createServer, type Server } from "node:http";
import { readFileSync } from "node:fs";
import { join } from "node:path";

export async function serveDir(dir: string, opts: { cutOnce?: string; overrides?: Record<string, Buffer> } = {}): Promise<{ url: string; server: Server; hits: string[] }> {
  const hits: string[] = [];
  let cut = opts.cutOnce;
  const server = createServer((req, res) => {
    const name = decodeURIComponent((req.url ?? "/").slice(1));
    hits.push(`${name}${req.headers.range ? ` ${req.headers.range}` : ""}`);
    let body: Buffer;
    try { body = opts.overrides?.[name] ?? readFileSync(join(dir, name)); } catch { res.writeHead(404).end(); return; }
    const m = /^bytes=(\d+)-$/.exec(String(req.headers.range ?? ""));
    if (m) {
      const start = Number(m[1]);
      res.writeHead(206, { "content-length": body.length - start, "content-range": `bytes ${start}-${body.length - 1}/${body.length}` });
      res.end(body.subarray(start));
      return;
    }
    if (cut === name) {
      cut = undefined;
      res.writeHead(200, { "content-length": body.length });
      // Close with FIN, not RST: destroy() resets the socket and the client's kernel can drop the half it has not read
      // yet, leaving an empty .part (a fresh download, not a resume) under load. end() delivers the half, then the
      // body is short of content-length and the client still sees a truncated download.
      res.write(body.subarray(0, Math.floor(body.length / 2)), () => res.socket?.end());
      return;
    }
    res.writeHead(200, { "content-length": body.length }).end(body);
  });
  await new Promise<void>((r) => server.listen(0, "127.0.0.1", r));
  const { port } = server.address() as { port: number };
  return { url: `http://127.0.0.1:${port}`, server, hits };
}
