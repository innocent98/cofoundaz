import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as api from './finance-import';
import * as clientModule from './client';
import upload201 from '@/test/fixtures/finance/finance_import/impb_upload_201.json';
import rowsPatch from '@/test/fixtures/finance/finance_import/impb_rows_patch.json';
import confirm200 from '@/test/fixtures/finance/finance_import/impb_confirm_200.json';
import list200 from '@/test/fixtures/finance/finance_import/impb_imports_list.json';
import profiles200 from '@/test/fixtures/finance/finance_import/impb_import_profiles.json';
import errXls from '@/test/fixtures/finance/finance_import/impb_error_xls_422.json';
import errPdf from '@/test/fixtures/finance/finance_import/impb_error_pdf_422.json';
import errTooLarge from '@/test/fixtures/finance/finance_import/impb_error_too_large_422.json';
import errTooMany from '@/test/fixtures/finance/finance_import/impb_error_too_many_rows_422.json';
import errMapping from '@/test/fixtures/finance/finance_import/impb_error_mapping_invalid_422.json';
import errStale from '@/test/fixtures/finance/finance_import/impb_error_confirm_stale_409.json';
import errAgain from '@/test/fixtures/finance/finance_import/impb_error_confirm_again_409.json';
import errNothing from '@/test/fixtures/finance/finance_import/impb_error_nothing_to_import_422.json';
import errUndoAgain from '@/test/fixtures/finance/finance_import/impb_error_undo_again_409.json';
import errOther from '@/test/fixtures/finance/finance_import/impb_error_other_workspace_404.json';

vi.mock('./client', async () => {
  const actual = await vi.importActual<typeof clientModule>('./client');
  return { ...actual, apiClient: vi.fn() };
});

const apiClient = vi.mocked(clientModule.apiClient);
const { ApiError } = clientModule;
const TOKEN = 'a'.repeat(64);

describe('finance import SDK', () => {
  beforeEach(() => vi.clearAllMocks());

  it('uploadImport sends one multipart part named file and unwraps the view', async () => {
    apiClient.mockResolvedValueOnce(upload201);
    const file = new File(['Date,Narration\n'], 'statement.csv', { type: 'text/csv' });
    const view = await api.uploadImport(file);
    const [path, init] = apiClient.mock.calls[0];
    expect(path).toBe('/finance/imports');
    expect(init?.method).toBe('POST');
    expect((init?.body as FormData).get('file')).toBe(file);
    expect(view.batch.status).toBe('draft');
    expect(view.suggested_mapping?.balance_column).toBe(4);
  });

  it('getImportPreview builds the status and cursor query', async () => {
    apiClient.mockResolvedValueOnce(upload201);
    await api.getImportPreview('b1', 'matches_existing', '10');
    expect(apiClient).toHaveBeenCalledWith('/finance/imports/b1/preview?status=matches_existing&cursor=10');
    apiClient.mockResolvedValueOnce(upload201);
    await api.getImportPreview('b1');
    expect(apiClient).toHaveBeenLastCalledWith('/finance/imports/b1/preview');
  });

  it('setImportRows always sends both lists and returns the new token', async () => {
    apiClient.mockResolvedValueOnce(rowsPatch);
    const res = await api.setImportRows('b1', { include: [10] });
    expect(apiClient).toHaveBeenCalledWith('/finance/imports/b1/rows', { method: 'PATCH', body: '{"include":[10],"exclude":[]}' });
    expect(res.totals.to_import).toBe(4);
    expect(res.preview_token).toBe(rowsPatch.data.preview_token);
  });

  it('confirmImport sends the token and remember_layout', async () => {
    apiClient.mockResolvedValueOnce(confirm200);
    const b = await api.confirmImport('b1', TOKEN, false);
    expect(apiClient).toHaveBeenCalledWith('/finance/imports/b1/confirm', {
      method: 'POST',
      body: JSON.stringify({ preview_token: TOKEN, remember_layout: false }),
    });
    expect(b.status).toBe('imported');
    expect(b.undo?.allowed).toBe(true);
  });

  it('a list body without its array reads as empty instead of throwing', async () => {
    apiClient.mockResolvedValueOnce({ data: {}, meta: null });
    expect(await api.listImports()).toEqual({ imports: [], next_cursor: null });
    apiClient.mockResolvedValueOnce({ data: {}, meta: null });
    expect(await api.listImportProfiles()).toEqual([]);
  });

  it('lists history and layouts, undo, discard and forget use the right routes', async () => {
    apiClient.mockResolvedValueOnce(list200);
    const page = await api.listImports('c1', 5);
    expect(apiClient).toHaveBeenLastCalledWith('/finance/imports?limit=5&cursor=c1');
    expect(page.imports[0].account_label).toBe('Access current');
    apiClient.mockResolvedValueOnce(profiles200);
    expect((await api.listImportProfiles())[0].label).toBe('Access current');
    apiClient.mockResolvedValue({ data: { deleted: true }, meta: null });
    await api.undoImport('b1');
    expect(apiClient).toHaveBeenLastCalledWith('/finance/imports/b1/undo', { method: 'POST' });
    await api.discardImport('b1');
    expect(apiClient).toHaveBeenLastCalledWith('/finance/imports/b1', { method: 'DELETE' });
    await api.deleteImportProfile('p1');
    expect(apiClient).toHaveBeenLastCalledWith('/finance/import-profiles/p1', { method: 'DELETE' });
  });
});

describe('toImportError', () => {
  const cases: [string, number, { error: { code: string; message: string } }][] = [
    ['xls', 422, errXls],
    ['pdf', 422, errPdf],
    ['too large', 422, errTooLarge],
    ['too many rows', 422, errTooMany],
    ['mapping', 422, errMapping],
    ['stale', 409, errStale],
    ['confirm again', 409, errAgain],
    ['nothing ticked', 422, errNothing],
    ['undo again', 409, errUndoAgain],
    ['other workspace', 404, errOther],
  ];
  it.each(cases)('surfaces the API code and message as returned (%s)', (_n, status, body) => {
    const fe = api.toImportError(new ApiError(status, '', body));
    expect(fe.code).toBe(body.error.code);
    expect(fe.message).toBe(body.error.message);
    expect(fe.status).toBe(status);
  });

  it('IMPORT_TOO_MANY_ROWS carries rows and max_rows from the top level of error', () => {
    const fe = api.toImportError(new ApiError(422, '', errTooMany));
    expect(fe.rows).toBe(5001);
    expect(fe.maxRows).toBe(5000);
  });

  it('IMPORT_MAPPING_INVALID keeps the field error', () => {
    const fe = api.toImportError(new ApiError(422, '', errMapping));
    expect(fe.fieldErrors.description_column).toBe('Each column can only be used once.');
  });

  it('a 413 from nginx as HTML becomes a plain "File is too large", never raw HTML', () => {
    const html = '<html><head><title>413 Request Entity Too Large</title></head><body>nginx</body></html>';
    const fe = api.toImportError(new ApiError(413, 'Request Entity Too Large', html));
    expect(fe.message).toBe(api.EDGE_TOO_LARGE_MESSAGE);
    expect(fe.message).not.toMatch(/html|5 MB/i);
    expect(fe.code).toBe('IMPORT_FILE_TOO_LARGE');
  });

  it('a 413 with the edge JSON body is the same message', () => {
    const body = { error: { code: 'PAYLOAD_TOO_LARGE', message: 'Request body is too large.', field_errors: [] } };
    expect(api.toImportError(new ApiError(413, '', body)).message).toBe(api.EDGE_TOO_LARGE_MESSAGE);
  });

  it('a gateway page with no JSON shows the fallback, not the page', () => {
    const fe = api.toImportError(new ApiError(502, 'Bad Gateway', '<html>502</html>'), 'Try again.');
    expect(fe.message).toBe('Try again.');
  });

  it('403 is the role message and marked forbidden', () => {
    const fe = api.toImportError(new ApiError(403, '', { error: { code: 'FORBIDDEN', message: 'nope' } }));
    expect(fe.forbidden).toBe(true);
    expect(fe.message).toBe('Finance is not available for your role.');
  });
});
