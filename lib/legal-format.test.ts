import { describe, expect, it } from 'vitest';
import {
  advisorDisplayName,
  counterpartyLine,
  legalNotificationHref,
  linkCountLabel,
  linkLabel,
  linksHidden,
  ownerLabel,
  requestIsOpen,
  returnedCopy,
  daysBetween,
  dueLabel,
  formatDate,
  formatMoney,
  monthGrid,
  overdueBanner,
  renewalLabel,
  shiftMonth,
  stepMeta,
} from './legal-format';

describe('legal-format', () => {
  it('formats money from minor units and never shows a null cost', () => {
    expect(formatMoney(50000, 'NGN')).toBe('₦500');
    expect(formatMoney(2000000, 'NGN')).toBe('₦20,000');
    expect(stepMeta({ authority: 'CAC', est_days: 1, est_cost_minor: 50000, est_cost_currency: 'NGN' })).toBe('CAC · est. 1 day · est. ₦500');
    expect(stepMeta({ authority: 'FIRS', est_days: 5, est_cost_minor: null, est_cost_currency: null })).toBe('FIRS · est. 5 days');
  });

  it('formats ISO dates without a timezone shift', () => {
    expect(formatDate('2026-11-16')).toBe('16 Nov 2026');
    expect(daysBetween('2026-11-13', '2026-11-16')).toBe(3);
  });

  it('words due and renewal states', () => {
    expect(dueLabel('2026-11-13', '2026-11-13')).toBe('Due today');
    expect(dueLabel('2026-11-16', '2026-11-13')).toBe('Due in 3 days');
    expect(dueLabel('2026-11-12', '2026-11-13')).toBe('Overdue by 1 day');
    expect(renewalLabel('2026-11-23', 'registered')).toBe('Renews 23 Nov 2026');
    expect(renewalLabel('2026-10-14', 'expired')).toBe('Expired 14 Oct 2026');
    expect(renewalLabel(null, 'drafting')).toBe('No renewal date');
  });

  it('pluralises the overdue banner', () => {
    expect(overdueBanner(1)).toBe('1 filing overdue. These carry penalties, handle it first.');
    expect(overdueBanner(2)).toBe('2 filings overdue. These carry penalties, handle them first.');
  });

  it('builds a Monday-first month grid', () => {
    const weeks = monthGrid(2026, 11);
    expect(weeks[0][0].iso).toBe('2026-10-26');
    expect(weeks[0][6].iso).toBe('2026-11-01');
    expect(weeks.flat().filter((c) => c.inMonth)).toHaveLength(30);
    expect(shiftMonth(2026, 12, 1)).toEqual({ year: 2027, month: 1 });
    expect(shiftMonth(2026, 1, -1)).toEqual({ year: 2025, month: 12 });
  });
});

describe('advisor request helpers', () => {
  it('reads one comment as "1 comment" and a nameless advisor as "Your legal advisor" (row 46)', () => {
    expect(returnedCopy('Ada Obi', 'NDA.pdf', 1)).toBe('Ada Obi returned NDA.pdf with 1 comment.');
    expect(returnedCopy('Ada Obi', 'NDA.pdf', 3)).toBe('Ada Obi returned NDA.pdf with 3 comments.');
    expect(returnedCopy('A team member', 'NDA.pdf', 0)).toBe('Your legal advisor returned NDA.pdf with 0 comments.');
    expect(advisorDisplayName(null)).toBe('Your legal advisor');
  });

  it('names the other party from the viewer side', () => {
    const base = { id: 'r', subject: 's', status: 'requested', attachment: { kind: 'file', id: 'f', title: 't' } } as const;
    expect(counterpartyLine({ ...base, comment_count: 0, advisor: { id: 'u', name: 'A team member' }, created_by: { id: 'x', name: 'Ada' } })).toBe(
      'Advisor: Legal advisor',
    );
    expect(
      counterpartyLine({
        ...base,
        note: null,
        returned_file: null,
        returned_at: null,
        cancelled_at: null,
        created_at: '',
        updated_at: '',
        requested_by: { name: 'Ada Founder' },
      }),
    ).toBe('Requested by Ada Founder');
  });

  it('keeps comments and drafts open only before a cancel or a return', () => {
    expect(requestIsOpen('requested')).toBe(true);
    expect(requestIsOpen('in_review')).toBe(true);
    expect(requestIsOpen('returned')).toBe(false);
    expect(requestIsOpen('cancelled')).toBe(false);
  });

  it('links both advisor request notifications to the request', () => {
    expect(legalNotificationHref('legal.advisor_request.created', { request_id: 'abc' })).toBe('/legal/requests/abc');
    expect(legalNotificationHref('legal.advisor_request.returned', { request_id: 'a/b' })).toBe('/legal/requests/a%2Fb');
    expect(legalNotificationHref('legal.advisor_request.returned', {})).toBe('/legal/requests');
  });

  it('links a flagged contract review to its findings', () => {
    expect(legalNotificationHref('legal.contract.flagged', { contract_id: 'c1', href: '/legal/review/c1' })).toBe('/legal/review/c1');
    expect(legalNotificationHref('legal.contract.flagged', {})).toBe('/legal/review');
  });

  it('links the new owner notification to the filing', () => {
    expect(legalNotificationHref('legal.compliance.assigned', { item_id: 'i1', href: '/legal' })).toBe('/legal/compliance?item=i1');
  });

  it('labels a filing owner, a former member and no owner', () => {
    expect(ownerLabel(null)).toBe('Unassigned');
    expect(ownerLabel({ id: 'u', name: 'Ada', active: true })).toBe('Ada');
    expect(ownerLabel({ id: 'u', name: 'A team member', active: false })).toBe('Former member');
  });

  it('counts links and names them for a writer, flagging a trashed document', () => {
    expect(linkCountLabel(1)).toBe('1 linked document');
    expect(linkCountLabel(2)).toBe('2 linked documents');
    const base = { id: 'l', document_id: 'd', file_id: null, created_at: '' };
    expect(linkLabel({ ...base, kind: 'document', name: 'Board resolution', trashed: false })).toBe('Board resolution');
    expect(linkLabel({ ...base, kind: 'document', name: 'Board resolution', trashed: true })).toBe('Board resolution (in the Documents bin)');
  });

  it("spots the advisor's reduced view, where names are withheld", () => {
    const hidden = { id: 'l', kind: 'file' as const, document_id: null, file_id: null, name: null, trashed: null, created_at: '' };
    expect(linksHidden([hidden])).toBe(true);
    expect(linksHidden([])).toBe(false);
    expect(linksHidden([{ ...hidden, name: 'cac-form-7.pdf', trashed: false }])).toBe(false);
  });
});
