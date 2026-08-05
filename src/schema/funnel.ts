import { z } from "zod";

/**
 * Contract between the "Mapeador de Funil" (funnel-mapping AI) and this MCP server.
 * The mapper AI must produce JSON matching FunnelDefinitionSchema; a human validates
 * it, then `create_funnel` turns it into a real pipeline in Kommo.
 */

export const FieldTypeSchema = z.enum([
  "text",
  "textarea",
  "numeric",
  "checkbox",
  "select",
  "multiselect",
  "date",
  "url",
  "radiobutton",
]);
export type FieldType = z.infer<typeof FieldTypeSchema>;

const OPTION_TYPES = new Set<FieldType>(["select", "multiselect", "radiobutton"]);

export const FieldEntitySchema = z.enum(["leads", "contacts", "companies", "customers"]);
export type FieldEntity = z.infer<typeof FieldEntitySchema>;

export const CustomFieldSchema = z
  .object({
    name: z.string().min(1, "field.name é obrigatório"),
    type: FieldTypeSchema,
    entity: FieldEntitySchema.default("leads"),
    required: z.boolean().default(false),
    options: z.array(z.string().min(1)).optional(),
  })
  .superRefine((field, ctx) => {
    if (OPTION_TYPES.has(field.type)) {
      if (!field.options || field.options.length === 0) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          message: `campo "${field.name}" é do tipo ${field.type} e precisa de "options" (lista de valores)`,
          path: ["options"],
        });
      }
    } else if (field.options && field.options.length > 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `campo "${field.name}" é do tipo ${field.type} e não aceita "options"`,
        path: ["options"],
      });
    }
  });
export type CustomField = z.infer<typeof CustomFieldSchema>;

export const StageSchema = z.object({
  name: z.string().min(1, "stage.name é obrigatório"),
  // Kommo default palette; free-form hex is also accepted by the API.
  color: z.string().regex(/^#([0-9a-fA-F]{6})$/, "color deve ser hex, ex: #99ccff").optional(),
});
export type Stage = z.infer<typeof StageSchema>;

export const FunnelDefinitionSchema = z.object({
  name: z.string().min(1, "name é obrigatório"),
  /**
   * Kommo always creates "Incoming leads" as the first status and "Won"/"Lost"
   * as the last two automatically — only the stages in between are declared here.
   */
  stages: z.array(StageSchema).min(1, "informe ao menos uma etapa intermediária"),
  fields: z.array(CustomFieldSchema).default([]),
});
export type FunnelDefinition = z.infer<typeof FunnelDefinitionSchema>;

export interface ValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  data?: FunnelDefinition;
}

export function validateFunnelDefinition(input: unknown): ValidationResult {
  const result = FunnelDefinitionSchema.safeParse(input);
  if (!result.success) {
    return {
      valid: false,
      errors: result.error.issues.map((issue) => `${issue.path.join(".") || "(raiz)"}: ${issue.message}`),
      warnings: [],
    };
  }

  const data = result.data;
  const warnings: string[] = [];

  const stageNames = data.stages.map((s) => s.name.trim().toLowerCase());
  const dupStages = stageNames.filter((n, i) => stageNames.indexOf(n) !== i);
  if (dupStages.length > 0) {
    warnings.push(`etapas com nomes repetidos: ${[...new Set(dupStages)].join(", ")}`);
  }

  const fieldKeys = data.fields.map((f) => `${f.entity}:${f.name.trim().toLowerCase()}`);
  const dupFields = fieldKeys.filter((k, i) => fieldKeys.indexOf(k) !== i);
  if (dupFields.length > 0) {
    warnings.push(`campos repetidos (mesmo nome + entidade): ${[...new Set(dupFields)].join(", ")}`);
  }

  if (data.stages.length > 15) {
    warnings.push("mais de 15 etapas intermediárias — confirme se não é melhor dividir em sub-funis");
  }

  return { valid: true, errors: [], warnings, data };
}
