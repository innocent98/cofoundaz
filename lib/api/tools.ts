import { apiClient } from './client';

// Tools directory (spec docs/superpowers/specs/2026-12-18-tools-directory-design.md, D-TOOL-1..7).
// Shapes come from the API's live captures (copied to test/fixtures/tools/), API PR 290.

export type ToolPrice = 'free' | 'free_plan' | 'paid';
export type ToolClickKind = 'visit' | 'connect';

export const TOOL_PRICE_LABELS: Record<ToolPrice, string> = {
  free: 'Free',
  free_plan: 'Free plan',
  paid: 'Paid',
};

/** The only routes Connect may open (D-TOOL-7). The API refuses anything else. */
export const TOOL_CONNECT_ROUTES: Array<{ route: string; label: string }> = [
  { route: '/finance/integrations', label: 'Finance › Integrations' },
];

export interface ToolCategory {
  key: string;
  label: string;
}

/** A tool as founders see it: 14 fields, nullable ones always present. */
export interface Tool {
  id: string;
  slug: string;
  name: string;
  one_liner: string;
  description: string | null;
  category: string;
  category_label: string;
  price: ToolPrice;
  url: string;
  logo_url: string | null;
  featured: boolean;
  maker: string | null;
  connect_route: string | null;
  earns_commission: boolean;
}

/** Admin adds ordering, visibility, timestamps and click counts. */
export interface AdminTool extends Tool {
  sort_order: number;
  active: boolean;
  created_at: string;
  updated_at: string;
  clicks: {
    last_7_days: number;
    last_30_days: number;
    all_time: number;
  };
}

export interface ToolsList {
  tools: Tool[];
  categories: ToolCategory[];
}

export interface AdminToolsList {
  tools: AdminTool[];
  categories: ToolCategory[];
}

export interface AdminToolCreate {
  name: string;
  one_liner: string;
  category: string;
  price: ToolPrice;
  url: string;
  slug?: string;
  description?: string | null;
  featured?: boolean;
  maker?: string | null;
  connect_route?: string | null;
  earns_commission?: boolean;
}

export type AdminToolPatch = Partial<AdminToolCreate>;

/** At most 1 MB, PNG / JPEG / WebP (the API checks the bytes too). */
export const TOOL_LOGO_MAX_BYTES = 1024 * 1024;
export const TOOL_LOGO_TYPES = ['image/png', 'image/jpeg', 'image/webp'];

/** GET /tools: active tools, featured first. Any signed-in user, no workspace needed. */
export async function listTools(params: { category?: string | null; q?: string | null } = {}): Promise<ToolsList> {
  const qs = new URLSearchParams();
  if (params.category) qs.set('category', params.category);
  const q = params.q?.trim();
  if (q) qs.set('q', q.slice(0, 80));
  const query = qs.toString();
  const res = await apiClient<{ data: ToolsList }>(`/tools${query ? `?${query}` : ''}`);
  return res.data;
}

/**
 * POST /tools/{id}/click → 204. Fire and forget: the caller has already opened the link or navigated, and a
 * failed count is never shown to the user (FE guide section 2).
 */
export function recordToolClick(id: string, kind: ToolClickKind): void {
  apiClient<unknown>(`/tools/${encodeURIComponent(id)}/click`, {
    method: 'POST',
    body: JSON.stringify({ kind }),
    keepalive: true,
  }).catch(() => {
    /* counting must never block or bother the user */
  });
}

// ---- Admin › Tools (moderation scope; Super Admin passes) ----

export async function listAdminTools(): Promise<AdminToolsList> {
  const res = await apiClient<{ data: AdminToolsList }>('/admin/tools');
  return res.data;
}

export async function createAdminTool(body: AdminToolCreate, reason: string): Promise<AdminTool> {
  const res = await apiClient<{ data: AdminTool }>('/admin/tools', {
    method: 'POST',
    body: JSON.stringify({ ...body, reason }),
  });
  return res.data;
}

export async function updateAdminTool(id: string, patch: AdminToolPatch, reason: string): Promise<AdminTool> {
  const res = await apiClient<{ data: AdminTool }>(`/admin/tools/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    body: JSON.stringify({ ...patch, reason }),
  });
  return res.data;
}

export async function setAdminToolActive(id: string, active: boolean, reason: string): Promise<AdminTool> {
  const res = await apiClient<{ data: AdminTool }>(
    `/admin/tools/${encodeURIComponent(id)}/${active ? 'show' : 'hide'}`,
    { method: 'POST', body: JSON.stringify({ reason }) }
  );
  return res.data;
}

/** PUT /admin/tools/order: every tool's id exactly once, hidden ones included. Returns the new Admin order. */
export async function reorderAdminTools(ids: string[], reason: string): Promise<AdminTool[]> {
  const res = await apiClient<{ data: { tools: AdminTool[] } }>('/admin/tools/order', {
    method: 'PUT',
    body: JSON.stringify({ ids, reason }),
  });
  return res.data.tools;
}

export async function uploadAdminToolLogo(id: string, file: File, reason: string): Promise<AdminTool> {
  const form = new FormData();
  form.append('file', file);
  form.append('reason', reason);
  const res = await apiClient<{ data: AdminTool }>(`/admin/tools/${encodeURIComponent(id)}/logo`, {
    method: 'POST',
    body: form,
  });
  return res.data;
}

/** Browser-side check before upload; returns the message to show, or null when the file is fine. */
export function toolLogoProblem(file: File): string | null {
  if (!TOOL_LOGO_TYPES.includes(file.type)) return 'Logo must be a PNG, JPG or WebP image.';
  if (file.size > TOOL_LOGO_MAX_BYTES) return 'Logo must be 1 MB or smaller.';
  return null;
}

/** Two-letter placeholder for a tool without a logo ("Beyric Note Taker" → "BN"). */
export function toolInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[1][0]).toUpperCase();
}
