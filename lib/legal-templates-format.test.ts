import { describe, expect, it } from 'vitest';
import { DRAFT_CHIP, GENERATE_BUDGET_COPY, MORE_IN_DOCUMENTS, isUnreviewed, jurisdictionLabel, sourceChip, valuesFieldErrors } from './legal-templates-format';

describe('legal templates format', () => {
  it('labels the three jurisdiction tags and passes an unknown one through', () => {
    expect(jurisdictionLabel('NG')).toBe('Nigeria');
    expect(jurisdictionLabel('US-DE')).toBe('Delaware, US');
    expect(jurisdictionLabel('GENERAL')).toBe('No local law');
    expect(jurisdictionLabel('KE')).toBe('KE');
  });

  it('says where an auto-filled value came from, and nothing for an empty one', () => {
    expect(sourceChip('profile')).toBe('From your profile');
    expect(sourceChip('formation')).toBe('From Formation');
    expect(sourceChip('legal_entity')).toBe('From your company details');
    expect(sourceChip('system')).toBe('Today');
    expect(sourceChip('template')).toBe('Default');
    expect(sourceChip(null)).toBeNull();
    expect(sourceChip('something_new')).toBeNull();
  });

  it('treats every non-reviewed template as unreviewed', () => {
    expect(isUnreviewed('draft')).toBe(true);
    expect(isUnreviewed('reviewed')).toBe(false);
  });

  it('maps values.<key> field errors onto the form keys', () => {
    expect(valuesFieldErrors({ 'values.purpose': 'Fill in Purpose of sharing.', folder: 'Extra inputs are not permitted' })).toEqual({
      purpose: 'Fill in Purpose of sharing.',
      folder: 'Extra inputs are not permitted',
    });
  });

  it('has no em or en dashes in its copy', () => {
    for (const s of [DRAFT_CHIP, GENERATE_BUDGET_COPY, MORE_IN_DOCUMENTS]) expect(s).not.toMatch(/[–—]/);
  });
});
