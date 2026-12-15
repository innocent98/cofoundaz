import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import * as api from '@/lib/api/analytics';
import { ApiError } from '@/lib/api/client';
import { LinkedExport } from './linked-export';
// Verbatim captures from cofoundaz-api/e2e/_captures/analytics_exports.
import ready from '@/test/fixtures/analytics_exports/report_pdf_ready.json';
import notFound from '@/test/fixtures/analytics_exports/get_not_yours_404.json';

const ROW = ready.data as unknown as api.ExportRow;

describe('LinkedExport (D5)', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('fetches the export by id when its row is not on the loaded pages', async () => {
    const spy = vi.spyOn(api, 'getExport').mockResolvedValue(ROW);
    render(<LinkedExport id={ROW.id} onPage={false}>{(r) => <p>row {r.name}</p>}</LinkedExport>);
    await waitFor(() => expect(screen.getByText('row Board pack')).toBeInTheDocument());
    expect(spy).toHaveBeenCalledWith(ROW.id);
    expect(screen.getByText(/older than the history/)).toBeInTheDocument();
  });

  it('does not fetch when the row is already on the page or there is no id', () => {
    const spy = vi.spyOn(api, 'getExport').mockResolvedValue(ROW);
    const { container, rerender } = render(<LinkedExport id={ROW.id} onPage>{() => <p>x</p>}</LinkedExport>);
    rerender(<LinkedExport id={null} onPage={false}>{() => <p>x</p>}</LinkedExport>);
    expect(spy).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('never sends a non-UUID highlight (path traversal) to the API', () => {
    const spy = vi.spyOn(api, 'getExport').mockResolvedValue(ROW);
    const { container } = render(<LinkedExport id="../../admin/users" onPage={false}>{() => <p>x</p>}</LinkedExport>);
    expect(spy).not.toHaveBeenCalled();
    expect(container).toBeEmptyDOMElement();
  });

  it('says so plainly when the API answers 404', async () => {
    vi.spyOn(api, 'getExport').mockRejectedValue(new ApiError(404, 'Not Found', notFound));
    render(<LinkedExport id="7a1c1f0e-0000-4000-8000-000000000000" onPage={false}>{() => <p>x</p>}</LinkedExport>);
    await waitFor(() => expect(screen.getByRole('status')).toHaveTextContent("We couldn't open the export from your link"));
    expect(screen.getByRole('status')).toHaveTextContent('Export not found.');
  });
});
