import { apiClient, ApiError } from './client';

export type SupportCategory = 'billing' | 'account' | 'bug' | 'how_to' | 'feature_request' | 'other';
export type SupportStatus = 'open' | 'resolved';

export const FOUNDER_CATEGORY_LABELS: Record<SupportCategory, string> = {
  billing: 'Billing',
  account: 'Account',
  bug: 'Something is broken',
  how_to: 'How do I...',
  feature_request: 'Feature request',
  other: 'Other',
};

export interface FounderTicketItem {
  id: string;
  number: string; // e.g. "T-1001"
  subject: string;
  category: SupportCategory;
  status: SupportStatus;
  last_message_at: string;
  last_author: 'founder' | 'staff';
}

export interface FounderTicketsResponse {
  tickets: FounderTicketItem[];
  next_cursor: string | null;
}

export interface FounderTicketMessage {
  id: string;
  author_kind: 'founder' | 'staff';
  author_name: string;
  is_mine: boolean;
  body: string;
  created_at: string;
}

export interface FounderTicketDetail {
  id: string;
  number: string;
  subject: string;
  category: SupportCategory;
  status: SupportStatus;
  created_at: string;
  resolved_at: string | null;
  messages: FounderTicketMessage[];
}

export interface CreateTicketPayload {
  category: SupportCategory;
  subject: string;
  body: string;
}

export interface SendMessagePayload {
  body: string;
}

/**
 * List tickets for the current workspace
 * GET /support/tickets?status=open|resolved&cursor=...
 */
export async function getFounderTickets(params?: {
  status?: 'open' | 'resolved';
  cursor?: string;
}): Promise<FounderTicketsResponse> {
  const query = new URLSearchParams();
  if (params?.status) query.set('status', params.status);
  if (params?.cursor) query.set('cursor', params.cursor);

  const qs = query.toString();
  const endpoint = `/support/tickets${qs ? `?${qs}` : ''}`;
  const res = await apiClient<{
    data: { tickets: FounderTicketItem[] };
    meta: { next_cursor: string | null };
  }>(endpoint);

  return {
    tickets: res.data.tickets,
    next_cursor: res.meta.next_cursor,
  };
}

/**
 * Create a new support ticket
 * POST /support/tickets
 */
export async function createFounderTicket(
  payload: CreateTicketPayload
): Promise<FounderTicketDetail> {
  const res = await apiClient<{ data: FounderTicketDetail }>('/support/tickets', {
    method: 'POST',
    body: JSON.stringify(payload),
  });
  return res.data;
}

/**
 * Get ticket thread detail
 * GET /support/tickets/{id}
 */
export async function getFounderTicket(id: string): Promise<FounderTicketDetail> {
  const res = await apiClient<{ data: FounderTicketDetail }>(
    `/support/tickets/${encodeURIComponent(id)}`
  );
  return res.data;
}

/**
 * Reply to a ticket thread — returns the updated flat ticket thread
 * POST /support/tickets/{id}/messages
 */
export async function sendFounderMessage(
  id: string,
  payload: SendMessagePayload
): Promise<FounderTicketDetail> {
  const res = await apiClient<{ data: FounderTicketDetail }>(
    `/support/tickets/${encodeURIComponent(id)}/messages`,
    {
      method: 'POST',
      body: JSON.stringify(payload),
    }
  );
  return res.data;
}

export { ApiError };
