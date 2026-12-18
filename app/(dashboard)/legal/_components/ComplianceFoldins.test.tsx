import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import type { ComplianceItem } from '@/lib/api/legal';

const api = vi.hoisted(() => ({
  updateComplianceItem: vi.fn(),
  createComplianceItem: vi.fn(),
  addComplianceLink: vi.fn(),
  removeComplianceLink: vi.fn(),
}));
const members = vi.hoisted(() => ({ listMembers: vi.fn() }));
const docs = vi.hoisted(() => ({ listDocuments: vi.fn(), listFiles: vi.fn() }));
vi.mock('@/lib/api/legal', async (orig) => ({ ...(await orig<object>()), ...api }));
vi.mock('@/lib/api/members', async (orig) => ({ ...(await orig<object>()), ...members }));
vi.mock('@/lib/api/documents', async (orig) => ({ ...(await orig<object>()), ...docs }));

import { FilingDrawer, LinksDialog } from './ComplianceForms';

// Placeholder people; the item mirrors the API L3-D guide §4 shapes.
const team = [
  { user_id: 'u-f', name: 'Ada Founder', email: 'founder@example.test', role: 'founder' },
  { user_id: 'u-tm', name: 'Tobi Team', email: 'tm@example.test', role: 'team_member' },
  { user_id: 'u-la', name: 'Lola Advisor', email: 'la@example.test', role: 'legal_advisor' },
  { user_id: 'u-m', name: 'Mo Mentor', email: 'm@example.test', role: 'mentor' },
];
const item = (over: Partial<ComplianceItem> = {}): ComplianceItem =>
  ({
    id: 'i-1', title: 'CAC annual return', authority: 'CAC', due_on: '2027-01-06', status: 'open', derived_status: 'upcoming',
    done_at: null, proof_url: null, recurrence: 'none', previous_item_id: null, created_by: 'u-f',
    owner_id: null, owner: null, links: [], created_at: '', updated_at: '', ...over,
  }) as ComplianceItem;

beforeEach(() => {
  vi.clearAllMocks();
  members.listMembers.mockResolvedValue(team);
  docs.listDocuments.mockResolvedValue([{ id: 'd-1', title: 'Board resolution' }]);
  docs.listFiles.mockResolvedValue([
    { id: 'f-1', filename: 'cac-form-7.pdf', scan_status: 'clean' },
    { id: 'f-2', filename: 'pending.pdf', scan_status: 'pending' },
  ]);
});

describe('Filing owner picker', () => {
  it('offers founders and team members only, and assigns one on create', async () => {
    api.createComplianceItem.mockResolvedValue(item());
    render(<FilingDrawer item={null} onClose={vi.fn()} onSaved={vi.fn().mockResolvedValue(undefined)} onGone={vi.fn()} />);
    const select = await screen.findByLabelText('Owner (optional)');
    await waitFor(() => expect(select).not.toBeDisabled());
    const labels = within(select).getAllByRole('option').map((o) => o.textContent);
    expect(labels).toEqual(['No owner', 'Ada Founder', 'Tobi Team']);
    fireEvent.change(screen.getByLabelText('Filing'), { target: { value: 'CAC annual return' } });
    fireEvent.change(screen.getByLabelText('Due date'), { target: { value: '2027-01-06' } });
    fireEvent.change(select, { target: { value: 'u-tm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save filing' }));
    await waitFor(() => expect(api.createComplianceItem).toHaveBeenCalled());
    expect(api.createComplianceItem.mock.calls[0][0].owner_id).toBe('u-tm');
  });

  it('leaves the owner out of an edit that does not change it, and sends null to clear', async () => {
    api.updateComplianceItem.mockResolvedValue(item());
    const owned = item({ owner_id: 'u-tm', owner: { id: 'u-tm', name: 'Tobi Team', active: true } });
    const { unmount } = render(<FilingDrawer item={owned} onClose={vi.fn()} onSaved={vi.fn().mockResolvedValue(undefined)} onGone={vi.fn()} />);
    await waitFor(() => expect(screen.getByLabelText('Owner (optional)')).not.toBeDisabled());
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateComplianceItem).toHaveBeenCalledTimes(1));
    expect('owner_id' in api.updateComplianceItem.mock.calls[0][1]).toBe(false);
    unmount();

    render(<FilingDrawer item={owned} onClose={vi.fn()} onSaved={vi.fn().mockResolvedValue(undefined)} onGone={vi.fn()} />);
    const select = screen.getByLabelText('Owner (optional)');
    await waitFor(() => expect(select).not.toBeDisabled());
    fireEvent.change(select, { target: { value: '' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(api.updateComplianceItem).toHaveBeenCalledTimes(2));
    expect(api.updateComplianceItem.mock.calls[1][1].owner_id).toBeNull();
  });

  it('keeps a former owner selectable and prompts for a new one', async () => {
    const stale = item({ owner_id: 'u-gone', owner: { id: 'u-gone', name: 'A team member', active: false } });
    render(<FilingDrawer item={stale} onClose={vi.fn()} onSaved={vi.fn()} onGone={vi.fn()} />);
    const select = await screen.findByLabelText('Owner (optional)');
    await waitFor(() => expect(select).not.toBeDisabled());
    expect(select).toHaveValue('u-gone');
    expect(within(select).getByRole('option', { name: 'Former member' })).toBeInTheDocument();
    expect(screen.getByText(/Pick a new owner/)).toBeInTheDocument();
  });

  it('shows the API owner error under the picker', async () => {
    const { ApiError } = await import('@/lib/api/client');
    const msg = 'The owner must be a founder or team member of this workspace.';
    api.updateComplianceItem.mockRejectedValue(
      new ApiError(422, 'x', { error: { code: 'VALIDATION_ERROR', message: msg, field_errors: [{ field: 'owner_id', message: msg }] } }),
    );
    render(<FilingDrawer item={item()} onClose={vi.fn()} onSaved={vi.fn()} onGone={vi.fn()} />);
    const select = await screen.findByLabelText('Owner (optional)');
    await waitFor(() => expect(select).not.toBeDisabled());
    fireEvent.change(select, { target: { value: 'u-f' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    expect((await screen.findAllByText(msg)).length).toBeGreaterThan(0);
  });
});

describe('Linked documents dialog', () => {
  it('links a document, skips unscanned files, and hands the whole item back', async () => {
    const linked = item({
      links: [{ id: 'l-1', kind: 'document', document_id: 'd-1', file_id: null, name: 'Board resolution', trashed: false, created_at: '' }],
    });
    api.addComplianceLink.mockResolvedValue(linked);
    const onChanged = vi.fn();
    render(<LinksDialog item={item()} onClose={vi.fn()} onChanged={onChanged} onGone={vi.fn()} />);
    const select = await screen.findByLabelText('Add from Documents');
    await waitFor(() => expect(select).not.toBeDisabled());
    expect(within(select).queryByRole('option', { name: 'pending.pdf' })).toBeNull();
    fireEvent.change(select, { target: { value: 'document:d-1' } });
    fireEvent.click(screen.getByRole('button', { name: 'Link' }));
    await waitFor(() => expect(api.addComplianceLink).toHaveBeenCalledWith('i-1', { document_id: 'd-1' }));
    expect(onChanged).toHaveBeenCalledWith(linked);
    const list = await screen.findByRole('list', { name: 'Linked documents' });
    expect(list).toHaveTextContent('Board resolution');
    // Already linked: no longer offered.
    expect(within(screen.getByLabelText('Add from Documents')).queryByRole('option', { name: 'Board resolution' })).toBeNull();
  });

  it('removes a link and marks a trashed document', async () => {
    const withLinks = item({
      links: [
        { id: 'l-1', kind: 'document', document_id: 'd-1', file_id: null, name: 'Board resolution', trashed: true, created_at: '' },
        { id: 'l-2', kind: 'file', document_id: null, file_id: 'f-1', name: 'cac-form-7.pdf', trashed: false, created_at: '' },
      ],
    });
    api.removeComplianceLink.mockResolvedValue(item({ links: [withLinks.links[1]] }));
    render(<LinksDialog item={withLinks} onClose={vi.fn()} onChanged={vi.fn()} onGone={vi.fn()} />);
    expect(screen.getByText('Board resolution (in the Documents bin)')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Remove Board resolution' }));
    await waitFor(() => expect(api.removeComplianceLink).toHaveBeenCalledWith('i-1', 'l-1'));
    await waitFor(() => expect(screen.queryByText('Board resolution (in the Documents bin)')).toBeNull());
  });

  it('hands a 404 on remove to onGone', async () => {
    const { ApiError } = await import('@/lib/api/client');
    api.removeComplianceLink.mockRejectedValue(new ApiError(404, 'x', { error: { code: 'NOT_FOUND', message: 'Not found.' } }));
    const onGone = vi.fn().mockResolvedValue(undefined);
    const withLink = item({ links: [{ id: 'l-2', kind: 'file', document_id: null, file_id: 'f-1', name: 'cac-form-7.pdf', trashed: false, created_at: '' }] });
    render(<LinksDialog item={withLink} onClose={vi.fn()} onChanged={vi.fn()} onGone={onGone} />);
    fireEvent.click(screen.getByRole('button', { name: 'Remove cac-form-7.pdf' }));
    await waitFor(() => expect(onGone).toHaveBeenCalled());
  });
});
