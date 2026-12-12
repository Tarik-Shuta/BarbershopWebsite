import { vi } from "vitest";

type Reply = { status?: number; body?: unknown } | unknown;
type Handler = (request: { url: URL; body: unknown }) => Reply | Promise<Reply>;

export type ApiCall = { method: string; path: string; url: URL; body: unknown };

const isReply = (value: unknown): value is { status?: number; body?: unknown } =>
  typeof value === "object" && value !== null && ("status" in value || "body" in value);

/**
 * Replaces fetch with a fake backend. Routes are "METHOD /path" (without /api and
 * without the query string); a route's value is the JSON body, a { status, body }
 * reply, or a function returning either. Unknown routes answer 404, so a missing
 * mock shows up as a failed request instead of a hang.
 */
export function mockApi(routes: Record<string, Reply | Handler>) {
  const calls: ApiCall[] = [];

  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input), "http://localhost");
    const method = (init.method ?? "GET").toUpperCase();
    const path = url.pathname.replace(/^\/api/, "");
    const body = typeof init.body === "string" ? JSON.parse(init.body) : undefined;
    calls.push({ method, path, url, body });

    const route = routes[`${method} ${path}`];
    if (route === undefined) return Response.json({ error: `No mock for ${method} ${path}` }, { status: 404 });
    const value = typeof route === "function" ? await (route as Handler)({ url, body }) : route;
    const reply = isReply(value) ? value : { body: value };
    return Response.json(reply.body ?? {}, { status: reply.status ?? 200 });
  });

  vi.stubGlobal("fetch", fetchMock);

  return {
    calls,
    /** Calls to one route, e.g. callsTo("PATCH /bookings/b1/decision"). */
    callsTo: (route: string) => calls.filter(({ method, path }) => `${method} ${path}` === route),
  };
}
