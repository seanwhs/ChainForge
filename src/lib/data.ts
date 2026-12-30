/**
 * Bundled seed data (the canonical inputs, like data/ in the original).
 * Registry JSON, telemetry JSON, reference lists, sample inventories.
 */
import registryDoc from "@/data/enterprise-defense.json";
import listsDoc from "@/data/lists.json";
import telemetryDoc from "@/data/soc-lab.json";
import invAgents from "@/data/inventories/northlake-retail-agents.json";
import invTerraform from "@/data/inventories/acme-saas-terraform.json";
import invMcp from "@/data/inventories/mcp-platform-manifest.json";

import type { Dict } from "@/lib/engine/registry";

export function registryJson(): Dict {
  return registryDoc as unknown as Dict;
}

export function referenceLists(): Record<string, string[]> {
  return Object.fromEntries(
    Object.entries(listsDoc as unknown as Record<string, unknown>).filter(([k]) => !k.startsWith("_")),
  ) as Record<string, string[]>;
}

export function telemetryEvents(): Dict[] {
  return telemetryDoc as unknown as Dict[];
}

export function builtinInventories(): Array<{ id: string; name: string; doc: Dict }> {
  return [
    { id: "northlake-retail-agents", name: "northlake-retail-agents", doc: invAgents as unknown as Dict },
    { id: "acme-saas-terraform", name: "acme-saas-terraform", doc: invTerraform as unknown as Dict },
    { id: "mcp-platform-manifest", name: "mcp-platform-manifest", doc: invMcp as unknown as Dict },
  ];
}
