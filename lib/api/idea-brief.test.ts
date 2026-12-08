import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as clientModule from './client';
import {
  canEditIdeaBrief,
  ideaBannerNeeded,
  ideaBriefApi,
  levelFromClarity,
  parseIdeaClarity,
  unclearKeys,
  type IdeaClaritySummary,
} from './idea-brief';
// Verbatim live captures from cofoundaz-api e2e/_captures/idea_brief/ (API develop c9283246).
import getSeeded from './__fixtures__/idea-brief/get_seeded.json';
import patchFounder from './__fixtures__/idea-brief/patch_founder.json';
import versionsList from './__fixtures__/idea-brief/versions_list.json';
import version1 from './__fixtures__/idea-brief/version_1.json';
import restoreV1 from './__fixtures__/idea-brief/restore_v1.json';
import dashBefore from './__fixtures__/idea-brief/dashboard_idea_clarity_before.json';
import dashInvestor from './__fixtures__/idea-brief/dashboard_idea_clarity_after_investor.json';
import overviewBefore from './__fixtures__/idea-brief/validation_overview_before.json';

vi.mock('./client', () => ({
  apiClient: vi.fn(),
  ApiError: class ApiError extends Error {
    constructor(public status: number, public statusText: string, public data: unknown) {
      super(`API Error ${status}: ${statusText}`);
    }
  },
}));

const api = vi.mocked(clientModule.apiClient);

describe('ideaBriefApi (guide idea-brief §2)', () => {
  beforeEach(() => vi.clearAllMocks());

  it('GET /idea-brief unwraps the seeded brief', async () => {
    api.mockResolvedValueOnce(getSeeded);
    const b = await ideaBriefApi.get();
    expect(api).toHaveBeenCalledWith('/idea-brief');
    expect(b.version).toBe(1);
    expect(b.areas.map((a) => a.key)).toEqual(['problem', 'customer', 'solution', 'alternatives', 'why_now', 'riskiest_assumption']);
    expect(b.areas[0].source).toBe('onboarding');
  });

  it('PATCH sends the version with only the changed areas', async () => {
    api.mockResolvedValueOnce(patchFounder);
    const b = await ideaBriefApi.patch({ version: 1, areas: { alternatives: { text: 'Phone calls' } } });
    expect(api).toHaveBeenCalledWith('/idea-brief', {
      method: 'PATCH',
      body: JSON.stringify({ version: 1, areas: { alternatives: { text: 'Phone calls' } } }),
    });
    expect(b.version).toBe(2);
  });

  it('lists versions newest first and reads one version', async () => {
    api.mockResolvedValueOnce(versionsList).mockResolvedValueOnce(version1);
    const rows = await ideaBriefApi.listVersions();
    expect(rows[0].version).toBeGreaterThan(rows[rows.length - 1].version);
    expect(rows[rows.length - 1].actor_kind).toBe('onboarding');
    const v = await ideaBriefApi.getVersion(1);
    expect(api).toHaveBeenLastCalledWith('/idea-brief/versions/1');
    expect(v.areas[0]).not.toHaveProperty('level');
  });

  it('restore posts the CURRENT brief version, not the restored one', async () => {
    api.mockResolvedValueOnce(restoreV1);
    const b = await ideaBriefApi.restore(1, 3);
    expect(api).toHaveBeenCalledWith('/idea-brief/versions/1/restore', { method: 'POST', body: JSON.stringify({ version: 3 }) });
    expect(b.version).toBe(4);
  });
});

describe('clarity helpers', () => {
  it('reads levels from a version clarity object (no per-area level there)', () => {
    const c = version1.data.clarity;
    expect(levelFromClarity(c, 'problem')).toBe('rough');
    expect(levelFromClarity(c, 'customer')).toBe('missing');
    expect(levelFromClarity({ ...c, rough_keys: [], missing_keys: [] }, 'customer')).toBe('clear');
  });

  it('parses idea_clarity from the dashboard and the Validation overview captures', () => {
    expect(parseIdeaClarity(dashBefore)).toEqual(dashBefore);
    expect(parseIdeaClarity(dashInvestor)?.has_brief).toBe(true);
    expect(parseIdeaClarity(overviewBefore.data.idea_clarity)?.rough_keys).toEqual(['problem']);
    expect(parseIdeaClarity(null)).toBeNull();
    expect(parseIdeaClarity({ error: true })).toBeNull();
  });

  it('L6 banner: shows while < 4 clear or the riskiest assumption is not clear', () => {
    const base = parseIdeaClarity(dashBefore) as IdeaClaritySummary;
    expect(ideaBannerNeeded(base)).toBe(true);
    const fourClearRiskyRough: IdeaClaritySummary = { ...base, clear_count: 4, rough_keys: ['riskiest_assumption'], missing_keys: ['why_now'] };
    expect(ideaBannerNeeded(fourClearRiskyRough)).toBe(true);
    const fourClearRiskyClear: IdeaClaritySummary = { ...base, clear_count: 4, rough_keys: ['why_now'], missing_keys: ['alternatives'] };
    expect(ideaBannerNeeded(fourClearRiskyClear)).toBe(false);
    expect(ideaBannerNeeded(null)).toBe(false);
  });

  it('lists unclear areas in the fixed order', () => {
    expect(unclearKeys(dashInvestor)).toEqual(['problem', 'customer', 'solution', 'alternatives', 'why_now', 'riskiest_assumption']);
  });

  it('only founders and team members edit (D-IDEA-2)', () => {
    expect(canEditIdeaBrief('founder', false)).toBe(true);
    expect(canEditIdeaBrief('team_member', false)).toBe(true);
    for (const r of ['mentor', 'accountant', 'legal_advisor', 'business_consultant', 'investor']) {
      expect(canEditIdeaBrief(r, false)).toBe(false);
    }
    expect(canEditIdeaBrief(null, true)).toBe(false);
  });
});
