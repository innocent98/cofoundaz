'use client';

import React, { useState } from 'react';
import { Loader2, Pencil, Plus, X } from 'lucide-react';
import {
  IDEA_ASSUMPTION_MAX,
  IDEA_ASSUMPTION_MAX_CHARS,
  type AssumptionRisk,
  type IdeaAssumption,
} from '@/lib/api/idea-brief';
import type { SaveResult } from './area-card';

const RISK_STYLE: Record<AssumptionRisk, string> = {
  high: 'bg-danger-tint text-danger-text border-danger-xf4c7c7',
  medium: 'bg-warning-50 text-warning-800 border-warning-500/40',
  low: 'bg-neutral-xe6efea text-ink-soft border-line-soft',
};

interface Props {
  assumptions: IdeaAssumption[];
  canEdit: boolean;
  blocked: boolean;
  onSave: (next: IdeaAssumption[]) => Promise<SaveResult>;
}

/** Candidate assumptions the brief carries (at most 5). Saving replaces the whole list. */
export function AssumptionsCard({ assumptions, canEdit, blocked, onSave }: Props) {
  const [editing, setEditing] = useState(false);
  const [rows, setRows] = useState<IdeaAssumption[]>([]);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const start = () => {
    setRows(assumptions.length ? assumptions.map((a) => ({ ...a })) : [{ statement: '', risk: 'medium' }]);
    setError(null);
    setEditing(true);
  };

  const update = (i: number, patch: Partial<IdeaAssumption>) =>
    setRows((rs) => rs.map((r, j) => (j === i ? { ...r, ...patch } : r)));

  const save = async () => {
    setSaving(true);
    setError(null);
    // Blank rows are dropped rather than sent (the API rejects an empty statement).
    const out = await onSave(rows.map((r) => ({ ...r, statement: r.statement.trim() })).filter((r) => r.statement));
    setSaving(false);
    if (out.ok) setEditing(false);
    else setError(out.message);
  };

  return (
    <section aria-labelledby="idea-assumptions" className="bg-white rounded-modal border border-line-soft shadow-card p-5 md:p-6 flex flex-col gap-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h3 id="idea-assumptions" className="text-base font-bold text-ink">Assumptions to test</h3>
          <p className="text-xs text-ink-soft">The beliefs your idea rests on. Up to {IDEA_ASSUMPTION_MAX}.</p>
        </div>
        {canEdit && !editing && (
          <button
            type="button"
            onClick={start}
            aria-label="Edit assumptions"
            className="min-h-11 md:min-h-0 shrink-0 inline-flex items-center gap-1.5 rounded-input border border-line-soft px-3 py-1.5 text-xs font-bold text-ink-body hover:bg-surface-ghost"
          >
            <Pencil className="w-3.5 h-3.5" /> Edit
          </button>
        )}
      </div>

      {editing ? (
        <div className="flex flex-col gap-3">
          {rows.map((r, i) => (
            <div key={i} className="flex flex-col md:flex-row gap-2 md:items-center">
              <label className="sr-only" htmlFor={`assumption-${i}`}>Assumption {i + 1}</label>
              <input
                id={`assumption-${i}`}
                value={r.statement}
                maxLength={IDEA_ASSUMPTION_MAX_CHARS}
                onChange={(e) => update(i, { statement: e.target.value })}
                placeholder="e.g. Traders will pay a monthly fee"
                className="min-h-11 md:min-h-0 flex-1 min-w-0 rounded-input border border-line-soft px-3 py-2 text-sm text-ink focus:outline-none focus:ring-2 focus:ring-brand-mid"
              />
              <div className="flex gap-2 items-center">
                <label className="sr-only" htmlFor={`assumption-risk-${i}`}>Risk for assumption {i + 1}</label>
                <select
                  id={`assumption-risk-${i}`}
                  value={r.risk}
                  onChange={(e) => update(i, { risk: e.target.value as AssumptionRisk })}
                  className="min-h-11 md:min-h-0 rounded-input border border-line-soft bg-white px-2 py-2 text-sm text-ink"
                >
                  <option value="high">High risk</option>
                  <option value="medium">Medium risk</option>
                  <option value="low">Low risk</option>
                </select>
                <button
                  type="button"
                  onClick={() => setRows((rs) => rs.filter((_, j) => j !== i))}
                  aria-label={`Remove assumption ${i + 1}`}
                  className="min-h-11 md:min-h-0 p-2 rounded-input text-ink-subtle hover:text-ink hover:bg-line"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          ))}
          {rows.length < IDEA_ASSUMPTION_MAX && (
            <button
              type="button"
              onClick={() => setRows((rs) => [...rs, { statement: '', risk: 'medium' }])}
              className="min-h-11 md:min-h-0 self-start inline-flex items-center gap-1.5 text-xs font-bold text-brand-strong"
            >
              <Plus className="w-3.5 h-3.5" /> Add assumption
            </button>
          )}
          <div className="flex gap-2 justify-end">
            <button
              type="button"
              onClick={() => { setEditing(false); setError(null); }}
              disabled={saving}
              className="min-h-11 md:min-h-0 rounded-card border border-neutral-xdcdcd6 bg-white px-4 py-1.5 text-xs font-bold hover:bg-surface-muted"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving || blocked}
              className="min-h-11 md:min-h-0 inline-flex items-center gap-1.5 rounded-card bg-brand-strong px-4 py-1.5 text-xs font-bold text-white hover:bg-brand-rail-ink disabled:opacity-60"
            >
              {saving && <Loader2 className="w-3.5 h-3.5 animate-spin" />} Save
            </button>
          </div>
          {error && <p role="alert" className="text-xs font-semibold text-danger-600">{error}</p>}
        </div>
      ) : assumptions.length === 0 ? (
        <p className="text-sm italic text-ink-subtle">No assumptions yet.</p>
      ) : (
        <ul className="flex flex-col gap-2">
          {assumptions.map((a, i) => (
            <li key={i} className="flex items-start gap-2 text-sm text-ink-body">
              <span className={`shrink-0 mt-0.5 rounded-full border px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider ${RISK_STYLE[a.risk] ?? RISK_STYLE.medium}`}>
                {a.risk}
              </span>
              <span className="break-words">{a.statement}</span>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
