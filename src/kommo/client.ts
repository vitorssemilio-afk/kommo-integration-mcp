import type { CustomField, FieldEntity, FunnelDefinition, Stage } from "../schema/funnel.js";

export interface KommoConfig {
  /** e.g. "minhaempresa" for minhaempresa.kommo.com */
  subdomain: string;
  /** Long-lived token generated in Kommo → Settings → Integrations */
  accessToken: string;
}

export class KommoApiError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly body: unknown,
  ) {
    super(message);
    this.name = "KommoApiError";
  }
}

interface KommoStatus {
  id: number;
  name: string;
  sort: number;
  color?: string;
  type?: number;
}

interface KommoPipeline {
  id: number;
  name: string;
  _embedded?: { statuses?: KommoStatus[] };
}

interface KommoCustomField {
  id: number;
  name: string;
  type: string;
  entity_type: string;
}

const KOMMO_FIELD_TYPE: Record<CustomField["type"], string> = {
  text: "text",
  textarea: "textarea",
  numeric: "numeric",
  checkbox: "checkbox",
  select: "select",
  multiselect: "multiselect",
  date: "date",
  url: "url",
  radiobutton: "radiobutton",
};

export class KommoClient {
  private readonly baseUrl: string;

  constructor(private readonly config: KommoConfig) {
    this.baseUrl = `https://${config.subdomain}.kommo.com/api/v4`;
  }

  private async request<T>(path: string, init: RequestInit = {}): Promise<T> {
    const res = await fetch(`${this.baseUrl}${path}`, {
      ...init,
      headers: {
        Authorization: `Bearer ${this.config.accessToken}`,
        "Content-Type": "application/json",
        ...init.headers,
      },
    });

    if (res.status === 204) {
      return undefined as T;
    }

    const text = await res.text();
    const body = text ? JSON.parse(text) : undefined;

    if (!res.ok) {
      const detail =
        body?.["validation-errors"]?.map((e: any) => JSON.stringify(e.errors)).join("; ") ??
        body?.title ??
        res.statusText;
      throw new KommoApiError(`Kommo API ${res.status}: ${detail}`, res.status, body);
    }

    return body as T;
  }

  async listPipelines(): Promise<KommoPipeline[]> {
    const data = await this.request<{ _embedded?: { pipelines?: KommoPipeline[] } }>(
      "/leads/pipelines",
    );
    return data._embedded?.pipelines ?? [];
  }

  async listCustomFields(entity: FieldEntity): Promise<KommoCustomField[]> {
    const data = await this.request<{ _embedded?: { custom_fields?: KommoCustomField[] } }>(
      `/${entity}/custom_fields`,
    );
    return data._embedded?.custom_fields ?? [];
  }

  /** Creates the pipeline with its intermediate stages in a single call. */
  async createPipeline(name: string, stages: Stage[]): Promise<KommoPipeline> {
    const payload = {
      name,
      _embedded: {
        statuses: stages.map((stage, index) => ({
          name: stage.name,
          sort: (index + 1) * 10,
          ...(stage.color ? { color: stage.color } : {}),
        })),
      },
    };

    const data = await this.request<{ _embedded?: { pipelines?: KommoPipeline[] } }>(
      "/leads/pipelines",
      { method: "POST", body: JSON.stringify([payload]) },
    );
    const pipeline = data._embedded?.pipelines?.[0];
    if (!pipeline) {
      throw new Error("Kommo não retornou o pipeline criado");
    }
    return pipeline;
  }

  async createCustomFields(entity: FieldEntity, fields: CustomField[]): Promise<KommoCustomField[]> {
    if (fields.length === 0) return [];

    const payload = fields.map((field) => ({
      name: field.name,
      type: KOMMO_FIELD_TYPE[field.type],
      is_required: field.required,
      ...(field.options
        ? { enums: field.options.map((value, i) => ({ value, sort: (i + 1) * 10 })) }
        : {}),
    }));

    const data = await this.request<{ _embedded?: { custom_fields?: KommoCustomField[] } }>(
      `/${entity}/custom_fields`,
      { method: "POST", body: JSON.stringify(payload) },
    );
    return data._embedded?.custom_fields ?? [];
  }
}

export interface CreateFunnelResult {
  pipeline: { id: number; name: string; statuses: { id: number; name: string }[] };
  fieldsByEntity: Record<string, { id: number; name: string }[]>;
}

/** Orchestrates pipeline + stages + custom fields creation for a validated funnel. */
export async function createFunnelInKommo(
  client: KommoClient,
  funnel: FunnelDefinition,
): Promise<CreateFunnelResult> {
  const pipeline = await client.createPipeline(funnel.name, funnel.stages);

  const fieldsByEntity: Record<string, { id: number; name: string }[]> = {};
  const fieldsByEntityMap = new Map<FieldEntity, CustomField[]>();
  for (const field of funnel.fields) {
    const list = fieldsByEntityMap.get(field.entity) ?? [];
    list.push(field);
    fieldsByEntityMap.set(field.entity, list);
  }

  for (const [entity, fields] of fieldsByEntityMap) {
    const created = await client.createCustomFields(entity, fields);
    fieldsByEntity[entity] = created.map((f) => ({ id: f.id, name: f.name }));
  }

  return {
    pipeline: {
      id: pipeline.id,
      name: pipeline.name,
      statuses: (pipeline._embedded?.statuses ?? []).map((s) => ({ id: s.id, name: s.name })),
    },
    fieldsByEntity,
  };
}
