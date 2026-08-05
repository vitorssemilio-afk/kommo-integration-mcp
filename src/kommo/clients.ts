import fs from "node:fs";
import { z } from "zod";

const ClientConfigSchema = z.object({
  label: z.string().optional(),
  subdomain: z.string().min(1),
  accessToken: z.string().min(1),
});

const ClientsFileSchema = z.record(z.string(), ClientConfigSchema);

export interface ClientConfig {
  key: string;
  label: string;
  subdomain: string;
  accessToken: string;
}

/** Loads and looks up per-client Kommo credentials from a JSON file, keyed by client name. */
export class ClientRegistry {
  private clients = new Map<string, ClientConfig>();

  constructor(private readonly filePath: string) {
    this.reload();
  }

  reload(): void {
    if (!fs.existsSync(this.filePath)) {
      throw new Error(
        `Arquivo de clientes não encontrado: ${this.filePath}. ` +
          `Copie clients.example.json para clients.json e preencha subdomínio/token de cada cliente.`,
      );
    }
    const raw = JSON.parse(fs.readFileSync(this.filePath, "utf-8"));
    const parsed = ClientsFileSchema.parse(raw);
    this.clients = new Map(
      Object.entries(parsed).map(([key, cfg]) => [
        key,
        { key, label: cfg.label ?? key, subdomain: cfg.subdomain, accessToken: cfg.accessToken },
      ]),
    );
  }

  list(): { key: string; label: string; subdomain: string }[] {
    return [...this.clients.values()].map(({ key, label, subdomain }) => ({ key, label, subdomain }));
  }

  get(key: string): ClientConfig {
    const client = this.clients.get(key);
    if (!client) {
      const available = [...this.clients.keys()].join(", ") || "(nenhum cadastrado)";
      throw new Error(`Cliente "${key}" não encontrado em clients.json. Clientes disponíveis: ${available}`);
    }
    return client;
  }
}
