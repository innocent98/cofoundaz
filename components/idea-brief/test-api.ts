import { vi } from 'vitest';

/**
 * Route the mocked `apiClient` by "METHOD path". Each route holds a queue of replies,
 * each a captured body (resolved) or `{ status, body }` (rejected as ApiError).
 * Every call is recorded with its parsed JSON body.
 */
export type Reply = unknown | { status: number; body: unknown };
export interface Call { key: string; body: unknown }

export function routeApi(
  api: ReturnType<typeof vi.fn>,
  ApiErr: new (s: number, t: string, d: unknown) => Error,
  routes: Record<string, Reply[]>,
) {
  const calls: Call[] = [];
  api.mockImplementation(async (path: string, init?: { method?: string; body?: string }) => {
    const key = `${init?.method ?? 'GET'} ${path}`;
    calls.push({ key, body: init?.body ? JSON.parse(init.body) : undefined });
    const queue = routes[key];
    if (!queue || queue.length === 0) throw new Error(`unexpected call: ${key}`);
    const reply = queue.length > 1 ? queue.shift() : queue[0];
    if (reply && typeof reply === 'object' && 'status' in reply && 'body' in reply) {
      const r = reply as { status: number; body: unknown };
      throw new ApiErr(r.status, 'Error', r.body);
    }
    return reply;
  });
  return calls;
}
