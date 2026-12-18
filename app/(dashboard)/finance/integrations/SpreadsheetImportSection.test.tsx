import React from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ApiError } from '@/lib/api/client';
import { SpreadsheetImportSection } from './SpreadsheetImportSection';
import upload201 from '@/test/fixtures/finance/finance_import/impb_upload_201.json';
import list200 from '@/test/fixtures/finance/finance_import/impb_imports_list.json';
import profiles200 from '@/test/fixtures/finance/finance_import/impb_import_profiles.json';
import errXls from '@/test/fixtures/finance/finance_import/impb_error_xls_422.json';

const push = vi.fn();
vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
const toast = vi.fn();
vi.mock('../ToastContext', () => ({ useToast: () => ({ triggerToast: toast }) }));
const m = vi.hoisted(() => ({
  uploadImport: vi.fn(),
  listImports: vi.fn(),
  listImportProfiles: vi.fn(),
  discardImport: vi.fn(),
  deleteImportProfile: vi.fn(),
  getImport: vi.fn(),
  undoImport: vi.fn(),
}));
vi.mock('@/lib/api/finance-import', async (orig) => ({ ...(await orig<typeof import('@/lib/api/finance-import')>()), ...m }));

const draft = {
  ...upload201.data.batch,
  id: 'd1',
  filename: 'draft.csv',
  draft_expires_at: new Date(Date.now() + 3600_000).toISOString(),
};

beforeEach(() => {
  m.listImports.mockResolvedValue({ imports: [draft, ...list200.data.imports], next_cursor: null });
  m.listImportProfiles.mockResolvedValue(profiles200.data.profiles);
});
afterEach(() => {
  Object.values(m).forEach((f) => f.mockReset());
  push.mockReset();
  toast.mockReset();
});

const pick = (file: File) => {
  const input = document.getElementById('sheet-file') as HTMLInputElement;
  fireEvent.change(input, { target: { files: [file] } });
};

describe('SpreadsheetImportSection', () => {
  it('lists history (draft with Continue and Discard, imported with Undo) and layouts', async () => {
    render(<SpreadsheetImportSection />);
    expect(await screen.findByText('access-statement.csv')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Continue' }).getAttribute('href')).toBe('/finance/integrations/import/d1');
    expect(screen.getByRole('button', { name: 'Discard draft' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Undo' })).toBeTruthy();
    expect(screen.getByText(/4 rows added/)).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Forget layout' })).toBeTruthy();
  });

  it('uploads once and opens the flow page', async () => {
    let resolve: (v: unknown) => void = () => undefined;
    m.uploadImport.mockImplementationOnce(() => new Promise((r) => (resolve = r)));
    render(<SpreadsheetImportSection />);
    const f = new File(['Date,Narration\n'], 'statement.csv');
    pick(f);
    pick(f);
    expect(m.uploadImport).toHaveBeenCalledTimes(1);
    resolve(upload201.data);
    await waitFor(() => expect(push).toHaveBeenCalledWith(`/finance/integrations/import/${upload201.data.batch.id}`));
  });

  it('refuses .xls before uploading, with the same advice as the API', async () => {
    render(<SpreadsheetImportSection />);
    pick(new File(['x'], 'old.xls'));
    expect(await screen.findByText(/old Excel file \(\.xls\)/)).toBeTruthy();
    expect(m.uploadImport).not.toHaveBeenCalled();
  });

  it('shows the API message for a refused file', async () => {
    m.uploadImport.mockRejectedValueOnce(new ApiError(422, '', errXls));
    render(<SpreadsheetImportSection />);
    pick(new File(['x'], 'locked.xlsx'));
    expect(await screen.findByText(errXls.error.message)).toBeTruthy();
  });

  it('a non-JSON 413 from the edge reads "File is too large", not HTML', async () => {
    m.uploadImport.mockRejectedValueOnce(new ApiError(413, 'Request Entity Too Large', '<html><body>413 nginx</body></html>'));
    render(<SpreadsheetImportSection />);
    pick(new File(['x'], 'big.csv'));
    expect(await screen.findByText(/^File is too large/)).toBeTruthy();
    expect(screen.queryByText(/nginx/)).toBeNull();
  });

  it('an upload that never gets a response (edge refusal without CORS) suggests splitting the file', async () => {
    m.uploadImport.mockRejectedValueOnce(new TypeError('Failed to fetch'));
    render(<SpreadsheetImportSection />);
    pick(new File(['x'], 'big.csv'));
    expect(await screen.findByText(/The upload didn't go through/)).toBeTruthy();
  });

  it('discarding a draft confirms first, then reloads', async () => {
    m.discardImport.mockResolvedValueOnce(undefined);
    render(<SpreadsheetImportSection />);
    fireEvent.click(await screen.findByRole('button', { name: 'Discard draft' }));
    const dialog = await screen.findByRole('dialog', { name: 'Discard this draft?' });
    fireEvent.click(dialog.querySelector('button.bg-danger-600') as HTMLButtonElement);
    await waitFor(() => expect(m.discardImport).toHaveBeenCalledWith('d1'));
    await waitFor(() => expect(m.listImports).toHaveBeenCalledTimes(2));
  });
});
