import { apiClient } from './client';
import type { DocFull, FormField, FormSection } from './documents';
import type { Contract, ReviewSummary } from './legal-contracts';

// Legal slice 3, Contract Templates (API L3-A) and Generate (API L3-C). Shapes are copied from the
// live captures in cofoundaz-api docs/fe-integration-guide-legal-templates.md and
// docs/fe-integration-guide-legal-generate-handoffs.md. The catalogue is read by founder, team
// member and legal advisor; generate is founder and team member only.

interface Envelope<T> {
  data: T;
  meta?: unknown;
}

const enc = encodeURIComponent;
const unwrap = <T>(res: Envelope<T>): T => res.data;

/** `NG`, `US-DE` or `GENERAL` (an instrument with no local law). Kept open for new tags. */
export type JurisdictionTag = string;
/** Every template is `draft` today, the three production ones included (guide §1). */
export type ReviewStatus = 'draft' | 'reviewed';

export interface LegalTemplateCard {
  key: string;
  name: string;
  one_liner: string;
  jurisdictions: JurisdictionTag[];
  review_status: ReviewStatus | string;
}

export interface LegalTemplateGroup {
  key: string;
  label: string;
  /** Only Fundraising has one: show it verbatim under the group. */
  note: string | null;
  templates: LegalTemplateCard[];
}

export interface LegalCatalogue {
  /** A group with nothing to show is left out: never hard-code five. */
  groups: LegalTemplateGroup[];
  disclaimer: string;
}

/** `form.fields[].source` adds `formation` to the Documents values. */
export interface LegalFormField extends Omit<FormField, 'source'> {
  source: string | null;
}

export interface LegalTemplateDetail extends LegalTemplateCard {
  group: string;
  kind: string;
  /** Heading strings; `form.sections` are objects with the rendered text. */
  sections: string[];
  disclaimer: string;
  form: {
    template_key: string;
    fields: LegalFormField[];
    sections: FormSection[];
    unfilled_required: string[];
    disclaimer: string | null;
    ai_available: boolean;
  };
}

export interface GenerateInput {
  /** Field keys from `form.fields[].key`. Auto-filled fields may be left out. */
  values: Record<string, string>;
  title?: string;
  counterparty?: string;
}

export interface GenerateResult {
  contract: Contract;
  document: DocFull;
  /** `queued`, or `skipped_budget` (no `job_id`) when the day's allowance is too low: the draft is still made. */
  review: ReviewSummary;
}

export async function listLegalTemplates(): Promise<LegalCatalogue> {
  return unwrap(await apiClient<Envelope<LegalCatalogue>>('/legal/templates'));
}

export async function getLegalTemplate(key: string): Promise<LegalTemplateDetail> {
  return unwrap(await apiClient<Envelope<LegalTemplateDetail>>(`/legal/templates/${enc(key)}`));
}

export async function generateFromTemplate(key: string, input: GenerateInput): Promise<GenerateResult> {
  return unwrap(
    await apiClient<Envelope<GenerateResult>>(`/legal/templates/${enc(key)}/generate`, {
      method: 'POST',
      body: JSON.stringify(input),
    }),
  );
}
