import { describe, expect, it } from 'vitest';
import { ApiError } from './client';
import { isWriterRequest, proofFileProblem, reviewedDraftProblem, toLegalError, type AdvisorRequest } from './legal';

describe('legal api helpers', () => {
  it('maps a 403 to a forbidden error and keeps the API message otherwise', () => {
    const forbidden = toLegalError(new ApiError(403, 'Forbidden', { error: { code: 'FORBIDDEN', message: 'x', field_errors: [] } }));
    expect(forbidden.forbidden).toBe(true);
    const bad = toLegalError(
      new ApiError(422, 'Unprocessable', { error: { code: 'VALIDATION_ERROR', message: 'Proof must be a PNG, JPEG, or PDF.', field_errors: [{ field: 'proof', message: 'Proof must be a PNG, JPEG, or PDF.' }] } }),
    );
    expect(bad.message).toBe('Proof must be a PNG, JPEG, or PDF.');
    expect(bad.fieldErrors.proof).toBe('Proof must be a PNG, JPEG, or PDF.');
    expect(toLegalError(new ApiError(404, 'Not Found', { error: { code: 'NOT_FOUND', message: 'Not found.' } })).notFound).toBe(true);
  });

  it('checks a proof file before upload', () => {
    expect(proofFileProblem(new File(['x'], 'a.png', { type: 'image/png' }))).toBeNull();
    expect(proofFileProblem(new File(['x'], 'a.html', { type: 'text/html' }))).toBe('Proof must be a PNG, JPEG, or PDF.');
    const big = new File([new Uint8Array(10 * 1024 * 1024 + 1)], 'a.pdf', { type: 'application/pdf' });
    expect(proofFileProblem(big)).toBe('Proof exceeds the 10 MB limit.');
  });

  it('checks a reviewed draft against the Documents allowlist and 15 MB cap', () => {
    expect(reviewedDraftProblem(new File(['x'], 'nda-reviewed.docx'))).toBeNull();
    expect(reviewedDraftProblem(new File(['x'], 'NOTES.MD'))).toBeNull();
    expect(reviewedDraftProblem(new File(['x'], 'run.exe'))).toMatch(/PDF, Word/);
    expect(reviewedDraftProblem(new File([], 'empty.pdf'))).toBe('That file is empty.');
    const big = new File([new Uint8Array(15 * 1024 * 1024 + 1)], 'a.pdf');
    expect(reviewedDraftProblem(big)).toBe('The reviewed draft exceeds the 15 MB limit.');
  });

  it('tells the founder shape from the advisor shape by the advisor field', () => {
    const attachment = { kind: 'file', id: 'f', title: 't' } as const;
    const writer: AdvisorRequest = {
      id: 'r', subject: 's', status: 'requested', comment_count: 0, attachment,
      advisor: { id: 'u', name: 'A' }, created_by: { id: 'c', name: 'B' },
    };
    const advisor: AdvisorRequest = {
      id: 'r', subject: 's', note: null, status: 'requested', attachment, returned_file: null, returned_at: null,
      cancelled_at: null, created_at: '', updated_at: '', requested_by: { name: 'B' },
    };
    expect(isWriterRequest(writer)).toBe(true);
    expect(isWriterRequest(advisor)).toBe(false);
  });
});
