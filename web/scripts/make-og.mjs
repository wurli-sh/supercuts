// Renders scripts/og.html to public/og.png at 1200x630 with agent-browser (D-33).
import { execFileSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const s = ["--session", `sc-og-${process.pid}`];
const run = (...a) => execFileSync("agent-browser", [...s, ...a], { stdio: "inherit" });
try {
  run("set", "viewport", "1200", "630");
  run("open", pathToFileURL(resolve(here, "og.html")).href);
  run("wait", "1000");
  run("screenshot", resolve(here, "../public/og.png"));
} finally {
  execFileSync("agent-browser", [...s, "close"], { stdio: "ignore" });
}
