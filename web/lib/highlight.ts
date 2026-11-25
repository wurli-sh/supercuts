import "server-only";
import Prism from "./prism-global";
import "prismjs/components/prism-clike";
import "prismjs/components/prism-javascript";
import "prismjs/components/prism-typescript";
import "prismjs/components/prism-bash";
import "prismjs/components/prism-json";

export type Lang = "bash" | "json" | "typescript";

// Usage lines only call our CLI: drop Prism's list of shell commands (it lights `install` as if it were one) and give
// the CLI name, hyphenated flags and `<placeholder>` arguments their own tokens.
delete Prism.languages.bash.function;
Prism.languages.insertBefore("bash", "keyword", {
  placeholder: /<[\w|.-]+>/,
  command: { pattern: /(^|[\s;|&])supercuts(?:-mcp)?(?=\s|$)/, lookbehind: true, alias: "function" },
  parameter: { pattern: /(^|[\s[|])--?[a-z][\w-]*/i, lookbehind: true },
});

/**
 * Highlights code to HTML on the server, so no Prism code ships to the browser. Prism escapes the source, so the
 * output is safe to set as inner HTML.
 */
export function highlight(code: string, lang: Lang): string {
  return Prism.highlight(code, Prism.languages[lang], lang);
}
