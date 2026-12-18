import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api/client';
import ImportFlowPage from './page';
import { SHEET_SWITCH_BLOCKED } from '@/lib/finance/importMapping';
import upload201 from '@/test/fixtures/finance/finance_import/impb_upload_201.json';
import mappingPut from '@/test/fixtures/finance/finance_import/impb_mapping_put.json';
import rowsPatch from '@/test/fixtures/finance/finance_import/impb_rows_patch.json';
import confirm200 from '@/test/fixtures/finance/finance_import/impb_confirm_200.json';
import importGet from '@/test/fixtures/finance/finance_import/impb_import_get.json';
import undo200 from '@/test/fixtures/finance/finance_import/impb_undo_200.json';
import errStale from '@/test/fixtures/finance/finance_import/impb_error_confirm_stale_409.json';
import errAgain from '@/test/fixtures/finance/finance_import/impb_error_preview_after_confirm_409.json';
import errMapping from '@/test/fixtures/finance/finance_import/impb_error_mapping_invalid_422.json';
import errOther from '@/test/fixtures/finance/finance_import/impb_error_other_workspace_404.json';

const TOKEN_A = 'a'.repeat(64);
const TOKEN_B = 'b'.repeat(64);

let role: string | null = 'founder';
vi.mock('@/components/workspace-context', () => ({ useWorkspace: () => ({ role, loading: false }) }));
const push = vi.fn();
vi.mock('next/navigation', () => ({ useParams: () => ({ id: 'b1' }), useRouter: () => ({ push }) }));
const toast = vi.fn();
vi.mock('../../../ToastContext', () => ({ useToast: () => ({ triggerToast: toast }) }));

const m = vi.hoisted(() => ({
  getImportPreview: vi.fn(),
  getImport: vi.fn(),
  setImportMapping: vi.fn(),
  setImportRows: vi.fn(),
  confirmImport: vi.fn(),
  undoImport: vi.fn(),
  discardImport: vi.fn(),
  listImports: vi.fn(),
  listImportProfiles: vi.fn(),
}));
vi.mock('@/lib/api/finance-import', async (orig) => {
  const actual = await orig<typeof import('@/lib/api/finance-import')>();
  return { ...actual, ...m };
});

/** The mapping PUT capture with a real-shaped (64 hex) token. */
const reviewView = (token = TOKEN_A) => ({ ...mappingPut.data, batch: upload201.data.batch, raw_head: upload201.data.raw_head, header: upload201.data.header, suggested_mapping: upload201.data.suggested_mapping, preview_token: token });

beforeEach(() => {
  role = 'founder';
  m.listImports.mockResolvedValue({ imports: [], next_cursor: null });
  m.listImportProfiles.mockResolvedValue([]);
});
afterEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  push.mockReset();
  toast.mockReset();
});

describe('import flow page', () => {
  it('a role without Finance sees the denial and nothing is fetched', async () => {
    role = 'mentor';
    render(<ImportFlowPage />);
    expect(await screen.findByText('Not available for your role')).toBeTruthy();
    expect(m.getImportPreview).not.toHaveBeenCalled();
  });

  it('opens Columns pre-filled from the suggestion, sends no balance_column, then shows Review', async () => {
    m.getImportPreview.mockResolvedValueOnce(upload201.data);
    m.setImportMapping.mockResolvedValueOnce(reviewView());
    render(<ImportFlowPage />);
    const date = (await screen.findByLabelText('Date')) as HTMLSelectElement;
    expect(date.value).toBe('0');
    expect(screen.getByText(/Dates read as day\/month \(17\/12 is 17 December\)/)).toBeTruthy();
    fireEvent.change(screen.getByLabelText('Account (optional)'), { target: { value: 'Access current' } });
    fireEvent.click(screen.getByRole('button', { name: 'Preview rows' }));
    await screen.findByRole('button', { name: 'Add 4 transactions' });
    const body = m.setImportMapping.mock.calls[0][1];
    expect(body).not.toHaveProperty('balance_column');
    expect(body.account_label).toBe('Access current');
    expect(screen.getByText(/1 row looks like ones already in your books/)).toBeTruthy();
    expect(screen.getByText('Not in naira')).toBeTruthy();
  });

  it('shows the API field error when the mapping is refused', async () => {
    m.getImportPreview.mockResolvedValueOnce(upload201.data);
    m.setImportMapping.mockRejectedValueOnce(new ApiError(422, '', errMapping));
    render(<ImportFlowPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Preview rows' }));
    expect((await screen.findAllByText('Each column can only be used once.')).length).toBe(2); // page banner + the field
  });

  it('switching away from a sheet with no usable columns says how to get past it and sends nothing', async () => {
    const sheets = [
      { name: 'Notes', index: 0, hidden: false },
      { name: 'Transactions', index: 1, hidden: false },
    ];
    m.getImportPreview.mockResolvedValueOnce({
      ...upload201.data,
      batch: { ...upload201.data.batch, file_kind: 'xlsx', sheets, sheet: 'Notes' },
      suggested_mapping: { ...upload201.data.suggested_mapping, sheet: 'Notes', date_column: null, description_column: null, amount_column: null, in_column: null, out_column: null },
    });
    render(<ImportFlowPage />);
    fireEvent.change(await screen.findByLabelText('Sheet'), { target: { value: 'Transactions' } });
    expect(await screen.findByText(SHEET_SWITCH_BLOCKED)).toBeTruthy();
    expect(m.setImportMapping).not.toHaveBeenCalled();
  });

  it('ticking a row sends PATCH and the next confirm uses the NEW token', async () => {
    m.getImportPreview.mockResolvedValueOnce(reviewView(TOKEN_A));
    m.setImportRows.mockResolvedValueOnce({ ...rowsPatch.data, preview_token: TOKEN_B });
    m.confirmImport.mockResolvedValueOnce(confirm200.data);
    render(<ImportFlowPage />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /Add row 10/ }));
    await waitFor(() => expect(m.setImportRows).toHaveBeenCalledWith('b1', { include: [10] }));
    await waitFor(() => expect((screen.getByRole('checkbox', { name: /Leave out row 10/ }) as HTMLInputElement).checked).toBe(true));
    fireEvent.click(screen.getByRole('button', { name: 'Add 4 transactions' }));
    await screen.findByText(/4 transactions added to your books/);
    expect(m.confirmImport).toHaveBeenCalledWith('b1', TOKEN_B, true);
  });

  it('a double click on confirm sends one request', async () => {
    m.getImportPreview.mockResolvedValueOnce(reviewView());
    let resolve: (v: unknown) => void = () => undefined;
    m.confirmImport.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    render(<ImportFlowPage />);
    const btn = await screen.findByRole('button', { name: 'Add 4 transactions' });
    fireEvent.click(btn);
    fireEvent.click(btn);
    expect(m.confirmImport).toHaveBeenCalledTimes(1);
    resolve(confirm200.data);
    await screen.findByRole('link', { name: 'View in Cash flow' });
  });

  it('a stale preview re-fetches, says so, and does not confirm again by itself', async () => {
    m.getImportPreview.mockResolvedValueOnce(reviewView(TOKEN_A)).mockResolvedValueOnce(reviewView(TOKEN_B));
    m.confirmImport.mockRejectedValueOnce(new ApiError(409, '', errStale)).mockResolvedValueOnce(confirm200.data);
    render(<ImportFlowPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add 4 transactions' }));
    expect(await screen.findByText(/The preview changed since you last saw it, so nothing was imported/)).toBeTruthy();
    expect(m.getImportPreview).toHaveBeenCalledTimes(2);
    expect(m.confirmImport).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Add 4 transactions' }));
    await screen.findByRole('link', { name: 'View in Cash flow' });
    expect(m.confirmImport).toHaveBeenLastCalledWith('b1', TOKEN_B, true);
  });

  it('an already-confirmed batch opens on Done with Undo; undo states the counts and updates the page', async () => {
    m.getImportPreview.mockRejectedValueOnce(new ApiError(409, '', errAgain));
    m.getImport.mockResolvedValue(importGet.data);
    m.undoImport.mockResolvedValueOnce(undo200.data);
    render(<ImportFlowPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Undo this import' }));
    expect(await screen.findByText(/1 of them was given a category since/)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Undo import' }));
    expect(await screen.findByText(/Undone by Ada Founder/)).toBeTruthy();
    expect(m.undoImport).toHaveBeenCalledTimes(1);
  });

  it('a tick on a batch confirmed elsewhere switches the page to Done', async () => {
    m.getImportPreview.mockResolvedValueOnce(reviewView());
    m.setImportRows.mockRejectedValueOnce(new ApiError(409, '', errAgain));
    m.getImport.mockResolvedValue(importGet.data);
    render(<ImportFlowPage />);
    fireEvent.click(await screen.findByRole('checkbox', { name: /Add row 10/ }));
    expect(await screen.findByRole('link', { name: 'View in Cash flow' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Add 4 transactions' })).toBeNull();
  });

  it('discard sends one DELETE even if clicked again while navigating', async () => {
    m.getImportPreview.mockResolvedValueOnce(upload201.data);
    m.discardImport.mockResolvedValue(undefined);
    render(<ImportFlowPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard draft' }));
    const dialog = await screen.findByRole('dialog', { name: 'Discard this draft?' });
    const btn = dialog.querySelector('button.bg-danger-600') as HTMLButtonElement;
    fireEvent.click(btn);
    fireEvent.click(btn);
    await waitFor(() => expect(push).toHaveBeenCalledWith('/finance/integrations'));
    expect(m.discardImport).toHaveBeenCalledTimes(1);
  });

  it('an expired or discarded draft says so', async () => {
    m.getImportPreview.mockRejectedValueOnce(new ApiError(404, '', errOther));
    render(<ImportFlowPage />);
    expect(await screen.findByText(/Drafts are deleted after 24 hours or when discarded/)).toBeTruthy();
  });
});
