import "server-only";
// Prism's language files register onto a global `Prism`. Core alone does not set one under Node, so set it here,
// before lib/highlight.ts imports the languages.
import Prism from "prismjs/components/prism-core";

(globalThis as unknown as { Prism: typeof Prism }).Prism = Prism;

export default Prism;
