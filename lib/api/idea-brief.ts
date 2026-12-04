import { apiClient } from './client';

/**
 * Idea Brief (Idea Clarity, API slice A). Shapes follow the live captures in
 * cofoundaz-api `e2e/_captures/idea_brief/` (copied to `lib/api/__fixtures__/idea-brief/`)
 * and `docs/fe-integration-guide-idea-brief.md`.
 */

export type IdeaAreaKey = 'problem' | 'customer' | 'solution' | 'alternatives' | 'why_now' | 'riskiest_assumption';
export type ClarityLevel = 'missing' | 'rough' | 'clear';
export type AssumptionRisk = 'low' | 'medium' | 'high';

/** Fixed order and labels (guide §2.4). The brief's own `label` wins where it is loaded. */
export const IDEA_AREAS: ReadonlyArray<{ key: IdeaAreaKey; label: string }> = [
  { key: 'problem', label: 'Problem' },
  { key: 'customer', label: 'Customer' },
  { key: 'solution', label: 'Solution' },
  { key: 'alternatives', label: 'Alternatives' },
  { key: 'why_now', label: 'Why now' },
  { key: 'riskiest_assumption', label: 'Riskiest assumption' },
];

export const IDEA_AREA_MAX_CHARS = 1000;
export const IDEA_ASSUMPTION_MAX = 5;
export const IDEA_ASSUMPTION_MAX_CHARS = 200;

export function areaLabel(key: string): string {
  return IDEA_AREAS.find((a) => a.key === key)?.label ?? key;
}

export interface IdeaClarity {
  clear_count: number;
  total: number;
  rough_keys: string[];
  missing_keys: string[];
}

/** `idea_clarity` on the dashboard summary and the Validation overview (a pure read). */
export interface IdeaClaritySummary extends IdeaClarity {
  /** false until someone opens the brief; the counts then describe the seed it would get. */
  has_brief: boolean;
}

export interface IdeaPerson {
  id: string;
  /** Never an e-mail; "A team member" when the member has no profile name. */
  name: string;
}

export interface IdeaArea {
  key: IdeaAreaKey;
  label: string;
  question: string;
  text: string;
  level: ClarityLevel;
  hint: string | null;
  source: string | null;
  updated_by: IdeaPerson | null;
  updated_at: string | null;
  edited_since_check: boolean;
  /** Always null in slice A; slice B fills it for the coach's Accept / Dismiss. */
  suggestion: { text: string; suggested_at: string } | null;
}

export interface IdeaAssumption {
  statement: string;
  risk: AssumptionRisk;
}

export interface IdeaBrief {
  id: string;
  version: number;
  clarity: IdeaClarity;
  areas: IdeaArea[];
  assumptions: IdeaAssumption[];
  updated_at: string;
  updated_by: IdeaPerson | null;
}

export interface IdeaVersionRow {
  version: number;
  actor_kind: string;
  actor: IdeaPerson | null;
  created_at: string;
  clarity: IdeaClarity;
}

export interface IdeaVersionDetail extends IdeaVersionRow {
  /** Trap (guide §7): no per-area `level` here; read `clarity` instead. */
  areas: Array<{ key: string; label: string; text: string }>;
  assumptions: IdeaAssumption[];
}

export interface IdeaBriefPatch {
  version: number;
  areas?: Partial<Record<IdeaAreaKey, { text: string }>>;
  /** Replaces the whole list when sent. */
  assumptions?: Array<{ statement: string; risk: AssumptionRisk }>;
}

type Envelope<T> = { data: T; meta?: unknown };

export const ideaBriefApi = {
  async get(): Promise<IdeaBrief> {
    return (await apiClient<Envelope<IdeaBrief>>('/idea-brief')).data;
  },
  async patch(body: IdeaBriefPatch): Promise<IdeaBrief> {
    return (await apiClient<Envelope<IdeaBrief>>('/idea-brief', { method: 'PATCH', body: JSON.stringify(body) })).data;
  },
  async listVersions(): Promise<IdeaVersionRow[]> {
    const res = await apiClient<Envelope<{ versions?: IdeaVersionRow[] }>>('/idea-brief/versions');
    return res.data?.versions ?? [];
  },
  async getVersion(n: number): Promise<IdeaVersionDetail> {
    return (await apiClient<Envelope<IdeaVersionDetail>>(`/idea-brief/versions/${n}`)).data;
  },
  /** `currentVersion` is the brief's CURRENT version, not the one being restored. */
  async restore(n: number, currentVersion: number): Promise<IdeaBrief> {
    return (
      await apiClient<Envelope<IdeaBrief>>(`/idea-brief/versions/${n}/restore`, {
        method: 'POST',
        body: JSON.stringify({ version: currentVersion }),
      })
    ).data;
  },
};

export const BRIEF_VERSION_CONFLICT = 'BRIEF_VERSION_CONFLICT';

/** Level of one area from a clarity object (versions carry no per-area level). */
export function levelFromClarity(clarity: IdeaClarity, key: string): ClarityLevel {
  if (clarity.missing_keys.includes(key)) return 'missing';
  if (clarity.rough_keys.includes(key)) return 'rough';
  return 'clear';
}

/** Defensive read of `idea_clarity` from a summary / overview payload; null when absent or malformed. */
export function parseIdeaClarity(raw: unknown): IdeaClaritySummary | null {
  if (!raw || typeof raw !== 'object') return null;
  const r = raw as Record<string, unknown>;
  if ((r as { error?: unknown }).error === true) return null;
  if (typeof r.clear_count !== 'number' || typeof r.total !== 'number') return null;
  return {
    has_brief: r.has_brief === true,
    clear_count: r.clear_count,
    total: r.total,
    rough_keys: Array.isArray(r.rough_keys) ? r.rough_keys.map(String) : [],
    missing_keys: Array.isArray(r.missing_keys) ? r.missing_keys.map(String) : [],
  };
}

/** Lead default L6: the Validation banner shows while < 4 areas are clear or the riskiest assumption is not. */
export function ideaBannerNeeded(c: IdeaClaritySummary | null): boolean {
  if (!c) return false;
  return c.clear_count < 4 || levelFromClarity(c, 'riskiest_assumption') !== 'clear';
}

/** Keys that are not clear, in the fixed area order. */
export function unclearKeys(c: IdeaClarity): IdeaAreaKey[] {
  return IDEA_AREAS.map((a) => a.key).filter((k) => levelFromClarity(c, k) !== 'clear');
}

/** Who may edit / restore (D-IDEA-2): founder + team member. Consultants read only (no suggest flow yet). */
export function canEditIdeaBrief(role: string | null, loading: boolean): boolean {
  if (role === 'founder' || role === 'team_member') return true;
  // Unknown role after load (profile failed): keep the founder UI, the server is the gate (as bb-access).
  return role === null && !loading;
}
