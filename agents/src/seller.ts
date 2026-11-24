// Reference seller: the hosted seller answers offers automatically (fixed-price policy); this agent only observes.
import type { ToolClient } from "./mcp.ts";
export const listDeals = (c: ToolClient) => c.call<{ deals: unknown[] }>("list_negotiations");
