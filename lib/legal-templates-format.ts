// Display helpers for the Legal templates gallery and generator (Legal slice 3, FE L3-2).
// No em or en dashes in any copy.

export const DRAFT_CHIP = 'Draft text, not yet reviewed by a lawyer';
export const MORE_IN_DOCUMENTS = 'More legal drafts in Documents';
export const GENERATE_BUDGET_COPY =
  "Draft created. Today's AI allowance is too low to review it now, so run the review when you are ready.";
export const TEMPLATE_GONE_COPY = "This template isn't available any more. Pick another one.";

const JURISDICTION_LABEL: Record<string, string> = {
  NG: 'Nigeria',
  'US-DE': 'Delaware, US',
  GENERAL: 'No local law',
};

export function jurisdictionLabel(tag: string): string {
  return JURISDICTION_LABEL[tag] ?? tag;
}

/** Where an auto-filled value came from. `null` (empty) and anything unknown get no chip. */
const SOURCE_CHIP: Record<string, string> = {
  profile: 'From your profile',
  formation: 'From Formation',
  legal_entity: 'From your company details',
  account: 'From your account',
  system: 'Today',
  template: 'Default',
  business_builder: 'From Business Builder',
};

export function sourceChip(source: string | null | undefined): string | null {
  return source ? (SOURCE_CHIP[source] ?? null) : null;
}

/** True unless a lawyer has reviewed the text (D-LEG-20); every template is a draft today. */
export function isUnreviewed(reviewStatus: string): boolean {
  return reviewStatus !== 'reviewed';
}

/** Map the generate 422's `values.<key>` field errors onto the form's field keys; the rest stay keyed as sent. */
export function valuesFieldErrors(fieldErrors: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, message] of Object.entries(fieldErrors)) {
    out[field.startsWith('values.') ? field.slice('values.'.length) : field] = message;
  }
  return out;
}
