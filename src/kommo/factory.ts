import { KommoClient } from "./client.js";
import type { ClientRegistry } from "./clients.js";

/** Creates and caches one KommoClient per client key, so each call reuses the same instance. */
export class KommoClientFactory {
  private readonly cache = new Map<string, KommoClient>();

  constructor(private readonly registry: ClientRegistry) {}

  forClient(key: string): KommoClient {
    let client = this.cache.get(key);
    if (!client) {
      const config = this.registry.get(key);
      client = new KommoClient({ subdomain: config.subdomain, accessToken: config.accessToken });
      this.cache.set(key, client);
    }
    return client;
  }
}
