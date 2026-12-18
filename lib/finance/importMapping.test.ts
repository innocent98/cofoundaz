import { describe, expect, it } from 'vitest';
import type { ImportBatch, ImportView } from '@/lib/api/finance-import';
import {
  accountSuggestions,
  addLabel,
  rowCount,
  canUndo,
  columnLetter,
  fileProblem,
  formFromView,
  isDraftLive,
  mappingBody,
  undoText,
} from './importMapping';
import upload201 from '@/test/fixtures/finance/finance_import/impb_upload_201.json';
import uploadXlsx from '@/test/fixtures/finance/finance_import/impb_upload_xlsx_201.json';
import remembered from '@/test/fixtures/finance/finance_import/impb_upload_again_remembered_layout.json';
import importGet from '@/test/fixtures/finance/finance_import/impb_import_get.json';
import list200 from '@/test/fixtures/finance/finance_import/impb_imports_list.json';
import undo200 from '@/test/fixtures/finance/finance_import/impb_undo_200.json';

const view = (fx: { data: unknown }) => fx.data as ImportView;

describe('formFromView', () => {
  it('pre-fills from suggested_mapping when nothing is mapped yet (CSV, signed)', () => {
    const f = formFromView(view(upload201));
    expect(f).toMatchObject({
      header_row: 4,
      date_column: 0,
      description_column: 1,
      amount_mode: 'signed',
      amount_column: 3,
      reference_column: 2,
      date_order: 'auto',
      sheet: null,
      account_label: '',
    });
  });

  it('reads the split shape and sheet of an XLSX suggestion', () => {
    const f = formFromView(view(uploadXlsx));
    expect(f).toMatchObject({ sheet: 'Statement', amount_mode: 'split', in_column: 5, out_column: 4, description_column: 2 });
  });

  it('uses the remembered mapping (keys in any order) and its account label', () => {
    const f = formFromView(view(remembered));
    expect(f.account_label).toBe('Access current');
    expect(f.amount_column).toBe(3);
  });
});

describe('mappingBody', () => {
  it('never sends balance_column or other unknown keys, and omits date_order when auto', () => {
    const { body, errors } = mappingBody(formFromView(view(upload201)));
    expect(errors).toEqual({});
    expect(body).toEqual({
      header_row: 4,
      date_column: 0,
      description_column: 1,
      amount_mode: 'signed',
      amount_column: 3,
      positive_is: 'in',
      reference_column: 2,
      account_label: null,
    });
  });

  it('sends only the columns the amount shape uses', () => {
    const f = { ...formFromView(view(uploadXlsx)), amount_column: 3, account_label: '  GTBank current ' };
    const { body } = mappingBody(f);
    expect(body).toMatchObject({ sheet: 'Statement', amount_mode: 'split', in_column: 5, out_column: 4, account_label: 'GTBank current' });
    expect(body).not.toHaveProperty('amount_column');
  });

  it('refuses a column used twice and missing required columns', () => {
    const f = { ...formFromView(view(upload201)), description_column: 0 };
    expect(mappingBody(f).errors.description_column).toBe('Each column can only be used once.');
    const g = { ...formFromView(view(upload201)), amount_mode: 'split' as const };
    const e = mappingBody(g).errors;
    expect(e.in_column).toBeTruthy();
    expect(e.out_column).toBeTruthy();
    expect(mappingBody({ ...g, header_row: null }).errors.header_row).toBeTruthy();
  });

  it('sends an explicit date order when the founder switched it', () => {
    expect(mappingBody({ ...formFromView(view(upload201)), date_order: 'mdy' }).body?.date_order).toBe('mdy');
  });
});

describe('fileProblem', () => {
  const f = (name: string, size = 10) => new File(['x'.repeat(size)], name);
  it('accepts csv and xlsx, refuses xls, pdf, others, empty and over 5 MB', () => {
    expect(fileProblem(f('a.csv'))).toBeNull();
    expect(fileProblem(f('a.XLSX'))).toBeNull();
    expect(fileProblem(f('a.xls'))).toMatch(/old Excel file/);
    expect(fileProblem(f('a.pdf'))).toMatch(/PDF statements/);
    expect(fileProblem(f('a.txt'))).toMatch(/\.xlsx\) or a CSV/);
    expect(fileProblem(f('a.csv', 0))).toBe('The file is empty.');
    const big = f('a.csv');
    Object.defineProperty(big, 'size', { value: 5 * 1024 * 1024 + 1 });
    expect(fileProblem(big)).toMatch(/^File is too large/);
  });
});

describe('history and undo helpers', () => {
  const now = new Date('2026-12-20T00:00:00Z');
  it('canUndo follows the undo block, else undo_until; never for undone', () => {
    const got = importGet.data as ImportBatch;
    expect(canUndo(got, now)).toBe(true);
    expect(canUndo({ ...got, undo: { allowed: false, rows: 4, recategorised_rows: 0 } }, now)).toBe(false);
    const listed = list200.data.imports[0] as ImportBatch;
    expect(canUndo(listed, now)).toBe(true);
    expect(canUndo(listed, new Date('2027-02-01T00:00:00Z'))).toBe(false);
    expect(canUndo(undo200.data as ImportBatch, now)).toBe(false);
  });

  it('undoText states rows removed, categories lost and the deadline', () => {
    const t = undoText(importGet.data as ImportBatch);
    expect(t).toMatch(/removes the 4 transactions added by access-statement\.csv, and nothing else/);
    expect(t).toMatch(/1 of them was given a category since; that category is lost/);
    expect(t).toMatch(/until /);
  });

  it('isDraftLive is false after draft_expires_at and for non-drafts', () => {
    const d = { status: 'draft' as const, draft_expires_at: '2026-12-19T10:49:52+00:00' };
    expect(isDraftLive(d, new Date('2026-12-19T00:00:00Z'))).toBe(true);
    expect(isDraftLive(d, new Date('2026-12-20T00:00:00Z'))).toBe(false);
    expect(isDraftLive({ status: 'imported', draft_expires_at: null })).toBe(false);
  });

  it('small helpers', () => {
    expect(addLabel(1)).toBe('Add 1 transaction');
    expect(addLabel(380)).toBe('Add 380 transactions');
    expect(rowCount(1)).toBe('1 row');
    expect(rowCount(4000)).toBe('4,000 rows');
    expect(accountSuggestions(['GTBank', 'gtbank', null, ' ', 'Access'])).toEqual(['GTBank', 'Access']);
    expect([0, 25, 26, 27].map(columnLetter)).toEqual(['A', 'Z', 'AA', 'AB']);
  });
});
