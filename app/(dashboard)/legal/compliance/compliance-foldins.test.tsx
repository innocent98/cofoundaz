import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import type { ComplianceItem } from '@/lib/api/legal';

// Owner column, owner filter and link counts on the Compliance page (FE L3-4).

const ws = vi.hoisted(() => ({ role: 'founder' as string }));
const api = vi.hoisted(() => ({ listComplianceItems: vi.fn() }));
const members = vi.hoisted(() => ({ listMembers: vi.fn() }));

vi.mock('next/navigation', () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock('@/components/workspace-context', () => ({
  useWorkspace: () => ({ role: ws.role, loading: false, me: { user: { id: 'u-f', email: 'x' } } }),
}));
vi.mock('../ToastContext', () => ({ useToast: () => ({ triggerToast: vi.fn() }) }));
vi.mock('@/lib/api/legal', async (orig) => ({ ...(await orig<object>()), ...api }));
vi.mock('@/lib/api/members', async (orig) => ({ ...(await orig<object>()), ...members }));

import CompliancePage from './page';

const filing = (over: Partial<ComplianceItem>): ComplianceItem =>
  ({
    id: 'c1', title: 'CAC annual return', authority: 'CAC', due_on: '2027-01-06', status: 'open', derived_status: 'upcoming',
    done_at: null, proof_url: null, recurrence: 'none', previous_item_id: null, created_by: 'u-f',
    owner_id: null, owner: null, links: [], created_at: '', updated_at: '', ...over,
  }) as ComplianceItem;

const owned = filing({
  owner_id: 'u-tm',
  owner: { id: 'u-tm', name: 'Tobi Team', active: true },
  links: [{ id: 'l1', kind: 'document', document_id: 'd1', file_id: null, name: 'Board resolution', trashed: false, created_at: '' }],
});
const formerOwner = filing({ id: 'c2', title: 'VAT return', owner_id: 'u-x', owner: { id: 'u-x', name: 'A team member', active: false } });
const unowned = filing({ id: 'c3', title: 'PAYE' });

beforeEach(() => {
  vi.clearAllMocks();
  ws.role = 'founder';
  api.listComplianceItems.mockResolvedValue([owned, formerOwner, unowned]);
  members.listMembers.mockResolvedValue([
    { user_id: 'u-f', name: 'Ada Founder', email: 'f@example.test', role: 'founder' },
    { user_id: 'u-tm', name: 'Tobi Team', email: 'tm@example.test', role: 'team_member' },
    { user_id: 'u-la', name: 'Lola Advisor', email: 'la@example.test', role: 'legal_advisor' },
  ]);
});

describe('Compliance owners and linked documents', () => {
  it('shows each owner, a former member and unassigned, with the link count', async () => {
    render(<CompliancePage />);
    const cards = await screen.findByRole('list', { name: 'Filings' });
    const rows = within(cards).getAllByRole('listitem');
    expect(rows[0]).toHaveTextContent('Owner: Tobi Team · 1 linked document');
    expect(rows[1]).toHaveTextContent('Owner: Former member');
    expect(rows[2]).toHaveTextContent('Owner: Unassigned');
    expect(within(rows[0]).getByRole('button', { name: 'Linked documents for CAC annual return' })).toHaveTextContent('Documents (1)');
  });

  it('filters by owner on the server, with Assigned to me for the signed-in writer', async () => {
    render(<CompliancePage />);
    const select = await screen.findByLabelText('Owner');
    await waitFor(() => expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Everyone', 'Assigned to me', 'Former member', 'Tobi Team']));
    api.listComplianceItems.mockResolvedValue([]);
    fireEvent.change(select, { target: { value: 'u-f' } });
    await waitFor(() => expect(api.listComplianceItems).toHaveBeenLastCalledWith({ owner_id: 'u-f' }));
    expect(await screen.findByText('No filings match these filters')).toBeInTheDocument();
  });

  it('legal advisor sees owners and a link count, but no Documents control and no Assigned to me', async () => {
    ws.role = 'legal_advisor';
    api.listComplianceItems.mockResolvedValue([
      { ...owned, links: [{ id: 'l1', kind: 'document', document_id: null, file_id: null, name: null, trashed: null, created_at: '' }] },
    ]);
    render(<CompliancePage />);
    const cards = await screen.findByRole('list', { name: 'Filings' });
    expect(cards).toHaveTextContent('Owner: Tobi Team · 1 linked document');
    expect(screen.queryByRole('button', { name: /Linked documents for/ })).toBeNull();
    const select = screen.getByLabelText('Owner');
    expect(within(select).getAllByRole('option').map((o) => o.textContent)).toEqual(['Everyone', 'Tobi Team']);
    expect(members.listMembers).not.toHaveBeenCalled();
  });
});
