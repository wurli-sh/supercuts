// Reference auditor: verifies a disclosure package through the auditor-role MCP server.
import type { ToolClient } from "./mcp.ts";
export const verifyPackage = (c: ToolClient, pkg: unknown, requireFinalized = true) =>
  c.call<{ ok: boolean; checks: Record<string, boolean>; amount: string; mode: string; error?: string }>("verify_disclosure", { package: pkg, requireFinalized });
