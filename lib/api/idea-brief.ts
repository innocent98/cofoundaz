import { apiClient } from './client';
import type { ChatConversation } from './aiChat';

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
  /** The coach's wording for an area a person wrote (guide §10.4). `level` is the level the area WOULD have. */
  suggestion: IdeaSuggestion | null;
}

export interface IdeaSuggestion {
  text: string;
  level: ClarityLevel;
  suggested_at: string;
}

/** Workspace-wide free coach tokens (D-IDEA-7, guide §10.6). */
export interface CoachAllowance {
  free_tokens: number;
  used: number;
  left: number;
}

/** Object or null on the brief; a STRING in the accept/dismiss response (guide §21). */
export interface StageSuggestion {
  status: 'pending';
  from_stage: string;
  to_stage: string;
  raised_at: string;
  /** Founder only; hide the buttons when false ("Your founder can move the stage"). */
  can_answer: boolean;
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
  /** The CALLER's coach conversation, or null (always null for read-only roles). Slice B. */
  coach_conversation_id?: string | null;
  coach_allowance?: CoachAllowance | null;
  /** Set once, never cleared; NOT "clear now" (read clarity.clear_count). Slice C. */
  first_all_clear_at?: string | null;
  stage_suggestion?: StageSuggestion | null;
}

export type CanvasType = 'lean' | 'business_model';

/** `canvas` is null on a dry run when that canvas was never opened (guide §21). Never read its version from a dry run. */
export interface CanvasPushResult {
  dry_run: boolean;
  added: Record<string, string[]>;
  canvas: { id: string; type: string; version: number } | null;
}

export interface AssumptionPushResult {
  dry_run: boolean;
  /** `{statement, risk}` on a dry run; full Validation rows (with `id`) on a real push. */
  added: Array<{ statement: string; risk: AssumptionRisk; id?: string }>;
  /** Statements as stored on the brief, not as sent. */
  skipped: string[];
}

export interface StageAnswerResult {
  stage_suggestion: 'accepted' | 'dismissed';
  stage: string;
  roadmap_offer?: {
    stage: string;
    has_roadmap: boolean;
    templates: Array<{ id: string; title: string; milestone_count: number; task_count: number; applied: boolean }>;
  };
}

export interface RecheckJobResult {
  status: 'ready' | 'nothing_to_check' | 'over_budget' | 'gone';
  checked?: string[];
  version?: number;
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
  /** POST /idea-brief/coach: 201 new (with the opener) or 200 resumed; the AI chat conversation shape. */
  async startCoach(): Promise<ChatConversation> {
    return (await apiClient<Envelope<ChatConversation>>('/idea-brief/coach', { method: 'POST' })).data;
  },
  async answerSuggestion(key: IdeaAreaKey, verb: 'accept' | 'dismiss'): Promise<IdeaBrief> {
    return (await apiClient<Envelope<IdeaBrief>>(`/idea-brief/areas/${key}/suggestion/${verb}`, { method: 'POST' })).data;
  },
  /** 202 `{job_id}`; poll `/jobs/{id}`. 409 RECHECK_IN_PROGRESS, 429 AI_BUDGET_EXHAUSTED. */
  async recheck(): Promise<{ job_id: string }> {
    return (await apiClient<Envelope<{ job_id: string }>>('/idea-brief/recheck', { method: 'POST' })).data;
  },
  /** `version` is the BRIEF's version as the user saw it, the same on the dry run and the real push. */
  async pushCanvas(body: { version: number; canvas_type: CanvasType; dry_run?: boolean }): Promise<CanvasPushResult> {
    return (await apiClient<Envelope<CanvasPushResult>>('/idea-brief/push/canvas', { method: 'POST', body: JSON.stringify(body) })).data;
  },
  async pushAssumptions(body: {
    version: number;
    statements?: string[];
    include_riskiest?: boolean;
    dry_run?: boolean;
  }): Promise<AssumptionPushResult> {
    return (await apiClient<Envelope<AssumptionPushResult>>('/idea-brief/push/assumptions', { method: 'POST', body: JSON.stringify(body) })).data;
  },
  /** Founder only. 409 STAGE_ALREADY_CHANGED (the question is then closed), 404 nothing pending. */
  async answerStage(verb: 'accept' | 'dismiss'): Promise<StageAnswerResult> {
    return (await apiClient<Envelope<StageAnswerResult>>(`/idea-brief/stage-suggestion/${verb}`, { method: 'POST' })).data;
  },
};

export const NOTHING_NEW_TO_PUSH = 'NOTHING_NEW_TO_PUSH';
export const ASSUMPTIONS_ALREADY_ADDED = 'ASSUMPTIONS_ALREADY_ADDED';
export const CANVAS_VERSION_CONFLICT = 'CANVAS_VERSION_CONFLICT';
export const STAGE_ALREADY_CHANGED = 'STAGE_ALREADY_CHANGED';
export const RECHECK_IN_PROGRESS = 'RECHECK_IN_PROGRESS';

/** Where the Idea Coach lives; `focus` preselects an area chip (mission nudge). */
export function ideaCoachHref(opts: { focus?: string | null; fromOnboarding?: boolean } = {}): string {
  const qs = new URLSearchParams();
  if (opts.focus && IDEA_AREAS.some((a) => a.key === opts.focus)) qs.set('focus', opts.focus);
  if (opts.fromOnboarding) qs.set('from', 'onboarding');
  const q = qs.toString();
  return `/business-builder/idea-brief/coach${q ? `?${q}` : ''}`;
}

/**
 * A mission task's `action` (guide §17.5): `{type: "idea_coach", focus}` opens the coach on that
 * area; anything else (null on every other task) has no link.
 */
export function missionActionHref(action: unknown): string | null {
  if (!action || typeof action !== 'object') return null;
  const a = action as { type?: unknown; focus?: unknown };
  if (a.type !== 'idea_coach') return null;
  return ideaCoachHref({ focus: typeof a.focus === 'string' ? a.focus : null });
}

/**
 * D-IDEA-1: offer the coach after onboarding when the stage is idea or validation,
 * or the one-liner is under 12 words.
 */
export function shouldOfferIdeaCoach(stage: string | null | undefined, description: string | null | undefined): boolean {
  if (stage === 'idea' || stage === 'validation') return true;
  const words = (description ?? '').trim().split(/\s+/).filter(Boolean).length;
  return words < 12;
}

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
