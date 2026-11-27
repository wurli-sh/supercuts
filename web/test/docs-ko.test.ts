import { describe, expect, it } from "vitest";
import { AGENT_RULES, CLI_COMMANDS, DOCS_SECTIONS, MCP_ENV, MCP_ROLES, QUICKSTART, SDK_PACKAGES } from "../lib/docs";
import { AGENT_RULES_KO, CLI_KO, cliKey, ENV_KO, PACKAGE_KO, QUICKSTART_KO, ROLE_SUMMARY_KO, SECTION_KO, TOOL_KO } from "../lib/docs-ko";

describe("Korean docs cover every English entry", () => {
  it("quickstart steps and agent rules line up one to one", () => {
    expect(QUICKSTART_KO).toHaveLength(QUICKSTART.length);
    expect(AGENT_RULES_KO).toHaveLength(AGENT_RULES.length);
  });
  it("every role, tool, env var, command, package and section has Korean", () => {
    for (const r of MCP_ROLES) {
      expect(ROLE_SUMMARY_KO[r.role]).toBeTruthy();
      for (const t of r.tools) expect(TOOL_KO[r.role][t.name], `${r.role}.${t.name}`).toBeTruthy();
    }
    for (const e of MCP_ENV) expect(ENV_KO[e.name], e.name).toBeTruthy();
    for (const c of CLI_COMMANDS) expect(CLI_KO[cliKey(c.usage)], cliKey(c.usage)).toBeTruthy();
    for (const p of SDK_PACKAGES) expect(PACKAGE_KO[p.name], p.name).toBeTruthy();
    for (const s of DOCS_SECTIONS) expect(SECTION_KO[s.id], s.id).toBeTruthy();
  });
});
