#!/usr/bin/env node
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { KommoClient } from "./kommo/client.js";
import { registerTools } from "./tools/register.js";

function requireEnv(name: string): string {
  const value = process.env[name];
  if (!value) {
    console.error(`Variável de ambiente ausente: ${name}`);
    process.exit(1);
  }
  return value;
}

async function main() {
  const subdomain = requireEnv("KOMMO_SUBDOMAIN");
  const accessToken = requireEnv("KOMMO_ACCESS_TOKEN");

  const client = new KommoClient({ subdomain, accessToken });

  const server = new McpServer({
    name: "kommo-integration-mcp",
    version: "0.1.0",
  });

  registerTools(server, client);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  console.error("Falha ao iniciar kommo-integration-mcp:", err);
  process.exit(1);
});
