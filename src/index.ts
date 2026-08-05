#!/usr/bin/env node
import path from "node:path";
import { fileURLToPath } from "node:url";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { ClientRegistry } from "./kommo/clients.js";
import { KommoClientFactory } from "./kommo/factory.js";
import { registerTools } from "./tools/register.js";

const projectRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

async function main() {
  const clientsFile = process.env.KOMMO_CLIENTS_FILE ?? path.join(projectRoot, "clients.json");
  const registry = new ClientRegistry(clientsFile);
  const factory = new KommoClientFactory(registry);

  const server = new McpServer({
    name: "kommo-integration-mcp",
    version: "0.1.0",
  });

  registerTools(server, registry, factory);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Falha ao iniciar kommo-integration-mcp:", err);
  process.exit(1);
});
