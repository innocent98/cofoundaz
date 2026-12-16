import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import React from 'react';
import { ApiError } from '@/lib/api/client';
import type { LegalCatalogue, LegalFormField, LegalTemplateDetail } from '@/lib/api/legal-templates';

const ws = vi.hoisted(() => ({ role: 'founder' as string }));
const api = vi.hoisted(() => ({ listLegalTemplates: vi.fn(), getLegalTemplate: vi.fn(), generateFromTemplate: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());
const push = vi.hoisted(() => vi.fn());

vi.mock('next/navigation', () => ({ useRouter: () => ({ push }) }));
vi.mock('@/components/workspace-context', () => ({ useWorkspace: () => ({ role: ws.role, loading: false }) }));
vi.mock('../ToastContext', () => ({ useToast: () => ({ triggerToast: toast }) }));
vi.mock('@/lib/api/legal-templates', async (orig) => ({ ...(await orig<object>()), ...api }));

import TemplatesPage from './page';

const DISCLAIMER =
  'This document is a draft template provided for convenience and is not legal advice. Cofoundaz is not a law firm. Have a qualified lawyer review it before you sign or rely on it.';
// Trimmed from the guide's list_flag_on.json capture.
const catalogue: LegalCatalogue = {
  groups: [
    { key: 'ndas', label: 'NDAs', note: null, templates: [
      { key: 'nda', name: 'One-way NDA', one_liner: 'A one-way NDA.', jurisdictions: ['NG', 'US-DE'], review_status: 'draft' },
      { key: 'mutual_nda', name: 'Mutual NDA', one_liner: 'Two-way confidentiality for partners and pilots.', jurisdictions: ['NG', 'US-DE'], review_status: 'draft' },
    ] },
    { key: 'fundraising', label: 'Fundraising', note: 'Standard instruments only. Anything negotiated belongs with a lawyer.', templates: [
      { key: 'safe', name: 'SAFE (Simple Agreement for Future Equity)', one_liner: 'A SAFE.', jurisdictions: ['GENERAL'], review_status: 'reviewed' },
    ] },
  ],
  disclaimer: DISCLAIMER,
};
const field = (over: Partial<LegalFormField> & { key: string; label: string }): LegalFormField => ({ type: 'text', required: false, value: '', state: 'empty', source: null, ai_draftable: false, ...over });
const detail: LegalTemplateDetail = {
  ...catalogue.groups[0].templates[0], group: 'ndas', kind: 'nda', sections: ['Parties'], disclaimer: DISCLAIMER,
  form: {
    template_key: 'nda', sections: [], unfilled_required: ['receiving_party', 'purpose'], disclaimer: DISCLAIMER, ai_available: false,
    fields: [
      field({ key: 'disclosing_party', label: 'Disclosing party', required: true, value: 'Placeholder Startup Ltd', state: 'filled', source: 'profile' }),
      field({ key: 'receiving_party', label: 'Receiving party', required: true }),
      field({ key: 'effective_date', label: 'Effective date', type: 'date', value: '2026-12-16', state: 'filled', source: 'system' }),
      field({ key: 'purpose', label: 'Purpose of sharing', type: 'longtext', required: true }),
    ],
  },
} as LegalTemplateDetail;

beforeEach(() => {
  vi.clearAllMocks();
  ws.role = 'founder';
  api.listLegalTemplates.mockResolvedValue(catalogue);
  api.getLegalTemplate.mockResolvedValue(detail);
});

describe('Legal templates gallery', () => {
  it('renders the groups the API returns, the fundraising note, tags, the draft chip and the disclaimer', async () => {
    render(<TemplatesPage />);
    expect(await screen.findByRole('heading', { name: 'NDAs' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Fundraising' })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'Commercial' })).toBeNull();
    expect(screen.getByText('Standard instruments only. Anything negotiated belongs with a lawyer.')).toBeInTheDocument();
    expect(screen.getAllByText('Nigeria')).toHaveLength(2);
    expect(screen.getByText('No local law')).toBeInTheDocument();
    // Two drafts, one reviewed.
    expect(screen.getAllByText('Draft text, not yet reviewed by a lawyer')).toHaveLength(2);
    expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: /More legal drafts in Documents/ })).toHaveAttribute('href', '/documents/templates');
  });

  it('gives the legal advisor the catalogue without Use template or the Documents link', async () => {
    ws.role = 'legal_advisor';
    render(<TemplatesPage />);
    await screen.findByRole('heading', { name: 'NDAs' });
    expect(screen.queryByRole('button', { name: /Use template/ })).toBeNull();
    expect(screen.queryByRole('link', { name: /More legal drafts/ })).toBeNull();
  });

  it('shows the role block on a 403', async () => {
    api.listLegalTemplates.mockRejectedValue(new ApiError(403, 'x', { error: { code: 'FORBIDDEN', message: 'no', field_errors: [] } }));
    render(<TemplatesPage />);
    expect(await screen.findByText('Not available for your role')).toBeInTheDocument();
  });
});

describe('Generator drawer', () => {
  it('prefills from the form with source chips, refuses empty required fields, then generates and opens the review', async () => {
    api.generateFromTemplate.mockResolvedValue({ contract: { id: 'c7' }, document: {}, review: { status: 'queued' } });
    render(<TemplatesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use template: One-way NDA' }));
    const dlg = await screen.findByRole('dialog', { name: 'One-way NDA' });
    expect(await within(dlg).findByDisplayValue('Placeholder Startup Ltd')).toBeInTheDocument();
    expect(within(dlg).getByText('From your profile')).toBeInTheDocument();
    expect(within(dlg).getByText('Today')).toBeInTheDocument();
    fireEvent.click(within(dlg).getByRole('button', { name: 'Generate draft' }));
    expect(within(dlg).getByText('Fill in Receiving party.')).toBeInTheDocument();
    expect(api.generateFromTemplate).not.toHaveBeenCalled();
    fireEvent.change(within(dlg).getByLabelText('Receiving party'), { target: { value: 'Example Partner Inc' } });
    fireEvent.change(within(dlg).getByLabelText('Purpose of sharing'), { target: { value: 'A pilot' } });
    fireEvent.change(within(dlg).getByLabelText('Other party (optional)'), { target: { value: 'Example Partner Inc' } });
    fireEvent.click(within(dlg).getByRole('button', { name: 'Generate draft' }));
    await waitFor(() => expect(push).toHaveBeenCalledWith('/legal/review/c7'));
    expect(api.generateFromTemplate).toHaveBeenCalledWith('nda', {
      values: { disclosing_party: 'Placeholder Startup Ltd', receiving_party: 'Example Partner Inc', effective_date: '2026-12-16', purpose: 'A pilot' },
      counterparty: 'Example Partner Inc',
    });
    expect(toast).toHaveBeenCalledWith('Draft created. The AI review is reading it now.');
  });

  it('says the review waits when the allowance is low (skipped_budget)', async () => {
    api.generateFromTemplate.mockResolvedValue({ contract: { id: 'c8' }, document: {}, review: { status: 'skipped_budget' } });
    api.getLegalTemplate.mockResolvedValue({ ...detail, form: { ...detail.form, fields: [detail.form.fields[0]] } });
    render(<TemplatesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use template: One-way NDA' }));
    const dlg = await screen.findByRole('dialog', { name: 'One-way NDA' });
    await within(dlg).findByDisplayValue('Placeholder Startup Ltd');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Generate draft' }));
    await waitFor(() => expect(toast).toHaveBeenCalledWith(expect.stringMatching(/allowance is too low/)));
  });

  it('maps the API 422 values.<key> errors onto the fields', async () => {
    api.getLegalTemplate.mockResolvedValue({ ...detail, form: { ...detail.form, fields: [field({ key: 'purpose', label: 'Purpose of sharing', value: 'x', state: 'filled' })] } });
    api.generateFromTemplate.mockRejectedValue(new ApiError(422, 'x', { error: { code: 'VALIDATION_ERROR', message: 'Expected text.', field_errors: [{ field: 'values.purpose', message: 'Expected text.' }] } }));
    render(<TemplatesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use template: One-way NDA' }));
    const dlg = await screen.findByRole('dialog', { name: 'One-way NDA' });
    await within(dlg).findByDisplayValue('x');
    fireEvent.click(within(dlg).getByRole('button', { name: 'Generate draft' }));
    expect(await within(dlg).findAllByText('Expected text.')).toHaveLength(2);
    expect(within(dlg).getByLabelText(/Purpose of sharing/)).toHaveAttribute('aria-invalid', 'true');
  });

  it('says a template that disappeared is not available', async () => {
    api.getLegalTemplate.mockRejectedValue(new ApiError(404, 'x', { error: { code: 'NOT_FOUND', message: 'Not found.', field_errors: [] } }));
    render(<TemplatesPage />);
    fireEvent.click(await screen.findByRole('button', { name: 'Use template: Mutual NDA' }));
    expect(await screen.findByText("This template isn't available any more. Pick another one.")).toBeInTheDocument();
  });
});
