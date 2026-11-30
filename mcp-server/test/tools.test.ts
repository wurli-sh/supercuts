// The exported TOOLS map is what docs and agents read: it must equal what each role's server actually registers.
import { describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import type { Role } from "@supercuts-seoul/core";
import type { Agent } from "@supercuts-seoul/coordinator";
import { createMcpServer, TOOLS } from "../src/server.ts";

// Tools are registered without touching the agent; listing them never calls a handler.
const fakeAgent = { home: "/nonexistent", ctx: {}, deployment: {} } as unknown as Agent;

describe.each(["buyer", "seller", "auditor"] as Role[])("%s MCP server", (role) => {
  it("registers exactly the tools in TOOLS", async () => {
    const server = createMcpServer(role, fakeAgent);
    const [a, b] = InMemoryTransport.createLinkedPair();
    const client = new Client({ name: "test", version: "0" });
    await Promise.all([server.connect(a), client.connect(b)]);
    const names = (await client.listTools()).tools.map((t) => t.name).sort();
    await client.close();
    expect(names).toEqual([...TOOLS[role]].sort());
  });
});
