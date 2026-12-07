import { api } from "./session.ts";

export type Service = { name: string; price: string };

let servicesRequest: Promise<Service[]> | undefined;

export function loadServices() {
  servicesRequest ??= api("/services")
    .then(async (response) => {
      if (!response.ok) throw new Error("Services are unavailable");
      const result = await response.json() as { services?: Service[] };
      return result.services ?? [];
    })
    .catch((error: unknown) => {
      servicesRequest = undefined;
      throw error;
    });
  return servicesRequest;
}
