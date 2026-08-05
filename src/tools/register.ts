import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import { createFunnelInKommo } from "../kommo/client.js";
import type { ClientRegistry } from "../kommo/clients.js";
import type { KommoClientFactory } from "../kommo/factory.js";
import { FunnelDefinitionSchema, validateFunnelDefinition } from "../schema/funnel.js";

const clientParamShape = {
  client: z
    .string()
    .describe(
      "Chave do cliente cadastrado em clients.json (ex: \"cliente-a\"). Use list_clients para ver as opções.",
    ),
};

const funnelInputShape = {
  funnel: z
    .any()
    .describe(
      "Definição do funil em JSON: { name, stages: [{name, color?}], fields?: [{name, type, entity?, required?, options?}] }",
    ),
};

function formatPreview(funnel: ReturnType<typeof validateFunnelDefinition>["data"]): string {
  if (!funnel) return "";
  const lines: string[] = [];
  lines.push(`Funil: ${funnel.name}`);
  lines.push("");
  lines.push("Etapas (Kommo adiciona automaticamente 'Entrada de leads' no início e 'Ganho'/'Perdido' no final):");
  funnel.stages.forEach((s, i) => lines.push(`  ${i + 1}. ${s.name}${s.color ? ` (${s.color})` : ""}`));
  if (funnel.fields.length > 0) {
    lines.push("");
    lines.push("Campos personalizados:");
    for (const f of funnel.fields) {
      const opts = f.options ? ` [opções: ${f.options.join(", ")}]` : "";
      lines.push(`  - ${f.name} (${f.type}, entidade: ${f.entity}${f.required ? ", obrigatório" : ""})${opts}`);
    }
  } else {
    lines.push("");
    lines.push("Nenhum campo personalizado.");
  }
  return lines.join("\n");
}

export function registerTools(server: McpServer, registry: ClientRegistry, factory: KommoClientFactory) {
  server.tool(
    "list_clients",
    "Lista os clientes cadastrados em clients.json (chave, nome e subdomínio Kommo), sem expor tokens. Use antes de list_pipelines/list_custom_fields/create_funnel para saber qual valor passar em \"client\".",
    {},
    async () => {
      return { content: [{ type: "text", text: JSON.stringify(registry.list(), null, 2) }] };
    },
  );

  server.tool(
    "validate_funnel",
    "Valida a definição de um funil (nome, etapas, campos) contra o schema esperado pelo Kommo, sem criar nada no CRM. Use antes de create_funnel para revisar erros e avisos.",
    funnelInputShape,
    async ({ funnel }) => {
      const result = validateFunnelDefinition(funnel);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              {
                valid: result.valid,
                errors: result.errors,
                warnings: result.warnings,
              },
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    "preview_funnel",
    "Gera um resumo legível (texto) do funil antes de criar no Kommo — etapas, cores e campos personalizados — para revisão humana.",
    funnelInputShape,
    async ({ funnel }) => {
      const result = validateFunnelDefinition(funnel);
      if (!result.valid || !result.data) {
        return {
          content: [{ type: "text", text: `Funil inválido:\n${result.errors.join("\n")}` }],
          isError: true,
        };
      }
      return { content: [{ type: "text", text: formatPreview(result.data) }] };
    },
  );

  server.tool(
    "list_pipelines",
    "Lista os funis (pipelines) já existentes na conta Kommo de um cliente, para evitar duplicar um funil que já existe.",
    clientParamShape,
    async ({ client: clientKey }) => {
      const client = factory.forClient(clientKey);
      const pipelines = await client.listPipelines();
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              pipelines.map((p) => ({
                id: p.id,
                name: p.name,
                statuses: p._embedded?.statuses?.map((s) => s.name) ?? [],
              })),
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    "list_custom_fields",
    "Lista os campos personalizados já existentes em uma entidade do Kommo (leads, contacts, companies, customers) de um cliente, para evitar recriar campos duplicados.",
    {
      ...clientParamShape,
      entity: z.enum(["leads", "contacts", "companies", "customers"]).default("leads"),
    },
    async ({ client: clientKey, entity }) => {
      const client = factory.forClient(clientKey);
      const fields = await client.listCustomFields(entity);
      return {
        content: [
          {
            type: "text",
            text: JSON.stringify(
              fields.map((f) => ({ id: f.id, name: f.name, type: f.type })),
              null,
              2,
            ),
          },
        ],
      };
    },
  );

  server.tool(
    "create_funnel",
    "Cria de fato o funil no Kommo de um cliente específico: o pipeline, suas etapas intermediárias e os campos personalizados associados. " +
      "SÓ deve ser chamada depois que um humano validou e aprovou a definição (via validate_funnel/preview_funnel), " +
      "e depois de confirmar com list_clients qual é o cliente correto. " +
      "Exige confirm=true como confirmação explícita, pois é uma operação que grava dados reais no CRM.",
    {
      ...clientParamShape,
      ...funnelInputShape,
      confirm: z
        .boolean()
        .describe("Deve ser true para confirmar que o funil foi revisado e aprovado por um humano."),
    },
    async ({ client: clientKey, funnel, confirm }) => {
      if (!confirm) {
        return {
          content: [
            {
              type: "text",
              text: "Criação abortada: confirm deve ser true. Revise o funil com preview_funnel antes de confirmar.",
            },
          ],
          isError: true,
        };
      }

      const parsed = FunnelDefinitionSchema.safeParse(funnel);
      if (!parsed.success) {
        return {
          content: [
            {
              type: "text",
              text: `Funil inválido, nada foi criado:\n${parsed.error.issues
                .map((i) => `- ${i.path.join(".") || "(raiz)"}: ${i.message}`)
                .join("\n")}`,
            },
          ],
          isError: true,
        };
      }

      try {
        const client = factory.forClient(clientKey);
        const result = await createFunnelInKommo(client, parsed.data);
        return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
      } catch (err) {
        const message = err instanceof Error ? err.message : String(err);
        return {
          content: [{ type: "text", text: `Falha ao criar funil no Kommo: ${message}` }],
          isError: true,
        };
      }
    },
  );
}
