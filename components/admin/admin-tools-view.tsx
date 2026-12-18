'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { AlertCircle, ArrowDown, ArrowUp, CheckCircle2, Eye, EyeOff, ImageUp, Pencil, Plus, RefreshCw, X } from 'lucide-react';
import { type AdminMeResponse } from '@/lib/api/admin';
import { formatApiErrorMessage } from '@/lib/api/client';
import { apiErrorInfo } from '@/lib/api/api-error';
import {
  listAdminTools,
  createAdminTool,
  updateAdminTool,
  setAdminToolActive,
  reorderAdminTools,
  uploadAdminToolLogo,
  toolLogoProblem,
  TOOL_CONNECT_ROUTES,
  TOOL_PRICE_LABELS,
  type AdminTool,
  type AdminToolCreate,
  type ToolCategory,
  type ToolPrice,
} from '@/lib/api/tools';
import { useDialogFocus } from '@/hooks/useDialogFocus';
import { ToolLogo } from '@/components/tools/tool-logo';
import { ReasonActionModal } from './admin-reports-view';

// Admin › Tools (D-TOOL-2). Moderation scope or Super Admin. Every write asks for a 10-500 character reason,
// which the API records in the audit log. Error copy is the API's own (captures in test/fixtures/tools/).

export interface AdminToolsViewProps {
  adminMe: AdminMeResponse;
  /** Returns true when staff access was revoked mid-session (the portal then shows its not-staff screen). */
  onPotentialRevoke?: (err: unknown) => boolean;
}

/** Featured first, then staff order, then name: the same order the API uses. */
function sortTools(tools: AdminTool[]): AdminTool[] {
  return [...tools].sort(
    (a, b) => Number(b.featured) - Number(a.featured) || a.sort_order - b.sort_order || a.name.localeCompare(b.name)
  );
}

type PendingAction =
  | { kind: 'hide' | 'show'; tool: AdminTool }
  | { kind: 'reorder'; tool: AdminTool; ids: string[]; direction: 'up' | 'down' }
  | { kind: 'logo'; tool: AdminTool; file: File };

export function AdminToolsView({ onPotentialRevoke }: AdminToolsViewProps): React.JSX.Element {
  const [tools, setTools] = useState<AdminTool[]>([]);
  const [categories, setCategories] = useState<ToolCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [rowError, setRowError] = useState<string | null>(null);
  const [drawer, setDrawer] = useState<{ mode: 'create' } | { mode: 'edit'; tool: AdminTool } | null>(null);
  const [pending, setPending] = useState<PendingAction | null>(null);
  const logoInputRef = useRef<HTMLInputElement>(null);
  const logoTargetRef = useRef<AdminTool | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setLoadError(null);
    try {
      const res = await listAdminTools();
      setTools(sortTools(res.tools));
      setCategories(res.categories);
    } catch (err) {
      if (onPotentialRevoke?.(err)) return;
      setLoadError(formatApiErrorMessage(err, "Couldn't load tools. Try again."));
    } finally {
      setLoading(false);
    }
  }, [onPotentialRevoke]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial fetch sets its own loading state
    void load();
  }, [load]);

  const upsert = (tool: AdminTool) => {
    setTools((prev) => sortTools(prev.some((t) => t.id === tool.id) ? prev.map((t) => (t.id === tool.id ? tool : t)) : [...prev, tool]));
  };

  const saved = (msg: string) => {
    setRowError(null);
    setNotice(`${msg} Your reason is recorded in the audit log.`);
  };

  /** Move a tool one place within its group (featured or not); the API takes every id, hidden ones included. */
  const move = (tool: AdminTool, direction: 'up' | 'down') => {
    const group = tools.filter((t) => t.featured === tool.featured);
    const i = group.findIndex((t) => t.id === tool.id);
    const j = direction === 'up' ? i - 1 : i + 1;
    if (j < 0 || j >= group.length) return;
    const reordered = [...group];
    [reordered[i], reordered[j]] = [reordered[j], reordered[i]];
    const featured = tool.featured ? reordered : tools.filter((t) => t.featured);
    const rest = tool.featured ? tools.filter((t) => !t.featured) : reordered;
    setPending({ kind: 'reorder', tool, ids: [...featured, ...rest].map((t) => t.id), direction });
  };

  const pickLogo = (tool: AdminTool) => {
    logoTargetRef.current = tool;
    setRowError(null);
    if (logoInputRef.current) {
      logoInputRef.current.value = '';
      logoInputRef.current.click();
    }
  };

  const onLogoChosen = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    const tool = logoTargetRef.current;
    if (!file || !tool) return;
    const problem = toolLogoProblem(file);
    if (problem) {
      setNotice(null);
      setRowError(`${tool.name}: ${problem}`);
      return;
    }
    setPending({ kind: 'logo', tool, file });
  };

  const confirmPending = async (reason: string) => {
    if (!pending) return;
    try {
      if (pending.kind === 'hide' || pending.kind === 'show') {
        upsert(await setAdminToolActive(pending.tool.id, pending.kind === 'show', reason));
        saved(pending.kind === 'hide' ? `${pending.tool.name} is hidden.` : `${pending.tool.name} is shown again.`);
      } else if (pending.kind === 'reorder') {
        setTools(sortTools(await reorderAdminTools(pending.ids, reason)));
        saved('Order saved.');
      } else if (pending.kind === 'logo') {
        upsert(await uploadAdminToolLogo(pending.tool.id, pending.file, reason));
        saved(`Logo for ${pending.tool.name} uploaded.`);
      }
    } catch (err) {
      if (onPotentialRevoke?.(err)) return;
      // Another staff member changed the list since it loaded: refresh so the retry sends the current ids.
      if (apiErrorInfo(err, '').code === 'TOOL_ORDER_MISMATCH') void load();
      throw err;
    }
  };

  const pendingCopy = (): { title: string; description: string; label: string; variant: 'danger' | 'primary' } => {
    if (!pending) return { title: '', description: '', label: '', variant: 'primary' };
    const name = pending.tool.name;
    switch (pending.kind) {
      case 'hide':
        return {
          title: `Hide ${name}`,
          description: `Hiding removes ${name} from every user's Tools page at once. It stays here, and you can show it again.`,
          label: 'Hide tool',
          variant: 'danger',
        };
      case 'show':
        return {
          title: `Show ${name}`,
          description: `${name} goes back on every user's Tools page at once.`,
          label: 'Show tool',
          variant: 'primary',
        };
      case 'reorder':
        return {
          title: `Move ${name} ${pending.direction}`,
          description: `${name} moves one place ${pending.direction}. Featured tools always stay first.`,
          label: 'Save order',
          variant: 'primary',
        };
      case 'logo':
        return {
          title: `Upload logo for ${name}`,
          description: `${pending.file.name} replaces the current logo on the Tools page.`,
          label: 'Upload logo',
          variant: 'primary',
        };
    }
  };

  const copy = pendingCopy();

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-ink">Tools</h2>
          <p className="text-xs text-ink-muted">
            The directory every user sees at /tools. Featured tools always list first.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            aria-label="Refresh tools"
            className="p-2 rounded-input border border-line text-ink-muted hover:text-ink hover:bg-surface-subtle"
          >
            <RefreshCw className="w-4 h-4" />
          </button>
          <button
            type="button"
            onClick={() => setDrawer({ mode: 'create' })}
            disabled={categories.length === 0}
            className="inline-flex items-center gap-1.5 px-3 py-2 text-sm font-medium rounded-input bg-brand-600 text-white hover:bg-brand-hover disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            Add tool
          </button>
        </div>
      </div>

      {notice && (
        <div role="status" className="flex items-start gap-2 p-3 rounded-card bg-success-50 border border-success-100 text-success-700 text-xs">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <p className="flex-1">{notice}</p>
          <button type="button" aria-label="Dismiss" onClick={() => setNotice(null)} className="shrink-0">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}
      {rowError && (
        <div role="alert" className="flex items-start gap-2 p-3 rounded-card bg-danger-50 border border-danger-200 text-danger-700 text-xs">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <p className="flex-1">{rowError}</p>
        </div>
      )}

      <input
        ref={logoInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp"
        className="hidden"
        aria-hidden="true"
        tabIndex={-1}
        onChange={onLogoChosen}
        data-testid="tool-logo-input"
      />

      {loadError ? (
        <div role="alert" className="p-4 rounded-card bg-danger-50 border border-danger-200 text-sm text-danger-700 space-y-2">
          <p>{loadError}</p>
          <button type="button" onClick={() => void load()} className="text-xs font-semibold underline">
            Try again
          </button>
        </div>
      ) : loading && tools.length === 0 ? (
        <div aria-busy="true" aria-label="Loading tools" className="h-40 bg-surface border border-line rounded-card animate-pulse" />
      ) : tools.length === 0 ? (
        <div className="p-8 bg-surface border border-line rounded-card text-center text-sm text-ink-muted">
          No tools yet. Add the first one.
        </div>
      ) : (
        <div className="bg-surface border border-line rounded-card overflow-x-auto">
          <table className="w-full min-w-[860px] text-sm">
            <caption className="sr-only">Tools in the directory</caption>
            <thead className="bg-surface-subtle text-xs text-ink-muted">
              <tr>
                <th scope="col" className="px-3 py-2 text-left font-medium">Order</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">Tool</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">Category</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">Price</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">Featured</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">Active</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Clicks 7d / 30d / all</th>
                <th scope="col" className="px-3 py-2 text-left font-medium">Edited</th>
                <th scope="col" className="px-3 py-2 text-right font-medium">Actions</th>
              </tr>
            </thead>
            <tbody>
              {tools.map((t) => {
                const group = tools.filter((x) => x.featured === t.featured);
                const idx = group.findIndex((x) => x.id === t.id);
                return (
                  <tr key={t.id} className={`border-t border-line ${t.active ? '' : 'bg-surface-subtle text-ink-muted'}`}>
                    <td className="px-3 py-2">
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label={`Move ${t.name} up`}
                          disabled={idx === 0}
                          onClick={() => move(t, 'up')}
                          className="p-1 rounded-[6px] text-ink-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-30"
                        >
                          <ArrowUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${t.name} down`}
                          disabled={idx === group.length - 1}
                          onClick={() => move(t, 'down')}
                          className="p-1 rounded-[6px] text-ink-muted hover:text-ink hover:bg-surface-subtle disabled:opacity-30"
                        >
                          <ArrowDown className="w-4 h-4" />
                        </button>
                      </div>
                    </td>
                    <th scope="row" className="px-3 py-2 text-left font-normal">
                      <div className="flex items-center gap-2">
                        <ToolLogo key={t.logo_url ?? 'none'} name={t.name} logoUrl={t.logo_url} size="sm" />
                        <div className="min-w-0">
                          <p className="font-medium text-ink">{t.name}</p>
                          {t.maker && <p className="text-xs text-ink-muted">{t.maker}</p>}
                        </div>
                      </div>
                    </th>
                    <td className="px-3 py-2">{t.category_label}</td>
                    <td className="px-3 py-2">{TOOL_PRICE_LABELS[t.price] ?? t.price}</td>
                    <td className="px-3 py-2">{t.featured ? 'Featured' : '—'}</td>
                    <td className="px-3 py-2">
                      <span
                        className={`px-2 py-0.5 rounded-full text-xs font-medium ${
                          t.active ? 'bg-success-50 text-success-700' : 'bg-neutral-100 text-ink-muted'
                        }`}
                      >
                        {t.active ? 'Shown' : 'Hidden'}
                      </span>
                    </td>
                    <td className="px-3 py-2 text-right tabular-nums">
                      {t.clicks.last_7_days} / {t.clicks.last_30_days} / {t.clicks.all_time}
                    </td>
                    <td className="px-3 py-2 text-xs text-ink-muted whitespace-nowrap">
                      {new Date(t.updated_at).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })}
                    </td>
                    <td className="px-3 py-2">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          type="button"
                          aria-label={`Edit ${t.name}`}
                          onClick={() => setDrawer({ mode: 'edit', tool: t })}
                          className="p-1.5 rounded-[6px] text-ink-muted hover:text-ink hover:bg-surface-subtle"
                        >
                          <Pencil className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`Upload logo for ${t.name}`}
                          onClick={() => pickLogo(t)}
                          className="p-1.5 rounded-[6px] text-ink-muted hover:text-ink hover:bg-surface-subtle"
                        >
                          <ImageUp className="w-4 h-4" />
                        </button>
                        <button
                          type="button"
                          aria-label={`${t.active ? 'Hide' : 'Show'} ${t.name}`}
                          onClick={() => setPending({ kind: t.active ? 'hide' : 'show', tool: t })}
                          className="p-1.5 rounded-[6px] text-ink-muted hover:text-ink hover:bg-surface-subtle"
                        >
                          {t.active ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      <ReasonActionModal
        isOpen={pending !== null}
        title={copy.title}
        description={copy.description}
        actionButtonLabel={copy.label}
        actionButtonVariant={copy.variant}
        onClose={() => setPending(null)}
        onConfirm={confirmPending}
      />

      {drawer && (
        <ToolDrawer
          key={drawer.mode === 'edit' ? drawer.tool.id : 'new'}
          tool={drawer.mode === 'edit' ? drawer.tool : null}
          categories={categories}
          onClose={() => setDrawer(null)}
          onSaved={(tool, created) => {
            upsert(tool);
            setDrawer(null);
            saved(created ? `${tool.name} added.` : `${tool.name} saved.`);
          }}
          onPotentialRevoke={onPotentialRevoke}
        />
      )}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Add / edit drawer
// ---------------------------------------------------------------------------

interface FormState {
  name: string;
  slug: string;
  one_liner: string;
  description: string;
  category: string;
  price: ToolPrice;
  url: string;
  featured: boolean;
  maker: string;
  connect_route: string;
  earns_commission: boolean;
}

function toForm(tool: AdminTool | null, categories: ToolCategory[]): FormState {
  return {
    name: tool?.name ?? '',
    slug: tool?.slug ?? '',
    one_liner: tool?.one_liner ?? '',
    description: tool?.description ?? '',
    category: tool?.category ?? categories[0]?.key ?? '',
    price: tool?.price ?? 'free',
    url: tool?.url ?? 'https://',
    featured: tool?.featured ?? false,
    maker: tool?.maker ?? '',
    connect_route: tool?.connect_route ?? '',
    earns_commission: tool?.earns_commission ?? false,
  };
}

/** The request body: every set field for a create, only what changed for an edit. */
function bodyFor(form: FormState, original: AdminTool | null): Partial<AdminToolCreate> {
  const nullable = (v: string) => (v.trim() ? v.trim() : null);
  const full: AdminToolCreate = {
    name: form.name.trim(),
    one_liner: form.one_liner.trim(),
    category: form.category,
    price: form.price,
    url: form.url.trim(),
    description: nullable(form.description),
    featured: form.featured,
    maker: nullable(form.maker),
    connect_route: form.connect_route || null,
    earns_commission: form.earns_commission,
  };
  if (!original) {
    const body: Partial<AdminToolCreate> = { ...full };
    if (form.slug.trim()) body.slug = form.slug.trim();
    if (body.description === null) delete body.description;
    if (body.maker === null) delete body.maker;
    if (body.connect_route === null) delete body.connect_route;
    return body;
  }
  const changed: Partial<AdminToolCreate> = {};
  (Object.keys(full) as Array<keyof AdminToolCreate>).forEach((k) => {
    if (full[k] !== (original[k as keyof AdminTool] ?? null)) {
      (changed as Record<string, unknown>)[k] = full[k];
    }
  });
  return changed;
}

const inputCls =
  'w-full px-3 py-2 text-sm bg-surface border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-600 aria-[invalid=true]:border-danger-600';

function ToolDrawer({
  tool,
  categories,
  onClose,
  onSaved,
  onPotentialRevoke,
}: {
  tool: AdminTool | null;
  categories: ToolCategory[];
  onClose: () => void;
  onSaved: (tool: AdminTool, created: boolean) => void;
  onPotentialRevoke?: (err: unknown) => boolean;
}) {
  const [form, setForm] = useState<FormState>(() => toForm(tool, categories));
  const [reason, setReason] = useState('');
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const dialogRef = useDialogFocus(true, submitting ? undefined : onClose);

  const set = <K extends keyof FormState>(k: K, v: FormState[K]) => setForm((f) => ({ ...f, [k]: v }));
  const body = bodyFor(form, tool);
  const hasChanges = tool === null || Object.keys(body).length > 0;
  const trimmedReason = reason.trim();
  const reasonValid = trimmedReason.length >= 10 && trimmedReason.length <= 500;
  const requiredFilled = Boolean(form.name.trim() && form.one_liner.trim() && form.url.trim() && form.category);
  const canSubmit = reasonValid && requiredFilled && hasChanges && !submitting;

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!canSubmit || submittingRef.current) return;
    submittingRef.current = true;
    setSubmitting(true);
    setError(null);
    setFieldErrors({});
    try {
      const saved = tool
        ? await updateAdminTool(tool.id, body, trimmedReason)
        : await createAdminTool(body as AdminToolCreate, trimmedReason);
      onSaved(saved, tool === null);
    } catch (err) {
      if (onPotentialRevoke?.(err)) return;
      const info = apiErrorInfo(err, "Couldn't save the tool. Try again.");
      const byField: Record<string, string> = {};
      for (const f of info.fieldErrors) byField[f.field.replace(/^body\./, '')] = f.message;
      if (info.code === 'TOOL_NAME_TAKEN') byField.name = info.message;
      if (info.code === 'TOOL_SLUG_TAKEN') byField.slug = info.message;
      setFieldErrors(byField);
      setError(info.message);
    } finally {
      submittingRef.current = false;
      setSubmitting(false);
    }
  };

  const fieldProps = (k: string) => ({
    'aria-invalid': fieldErrors[k] ? true : undefined,
    'aria-describedby': fieldErrors[k] ? `tool-${k}-error` : undefined,
  });
  const fieldError = (k: string) =>
    fieldErrors[k] ? (
      <p id={`tool-${k}-error`} className="text-xs text-danger-700">
        {fieldErrors[k]}
      </p>
    ) : null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-ink/40">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="tool-drawer-title"
        className="h-full w-full md:max-w-md bg-surface border-l border-line shadow-raised flex flex-col"
      >
        <div className="flex items-center justify-between px-5 py-4 border-b border-line">
          <h2 id="tool-drawer-title" className="text-base font-semibold text-ink">
            {tool ? `Edit ${tool.name}` : 'Add tool'}
          </h2>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            aria-label="Close"
            className="p-1 rounded-[6px] text-ink-muted hover:text-ink disabled:opacity-50"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={submit} className="flex-1 overflow-y-auto px-5 py-4 space-y-4 text-sm">
          {error && (
            <div role="alert" className="flex items-start gap-2 p-3 rounded-card bg-danger-50 border border-danger-200 text-danger-700 text-xs">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <p>{error}</p>
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="tool-name" className="font-medium text-ink">Name</label>
            <input id="tool-name" className={inputCls} maxLength={80} value={form.name} onChange={(e) => set('name', e.target.value)} {...fieldProps('name')} />
            {fieldError('name')}
          </div>

          {!tool && (
            <div className="space-y-1">
              <label htmlFor="tool-slug" className="font-medium text-ink">
                Slug <span className="font-normal text-ink-subtle">(optional, made from the name)</span>
              </label>
              <input id="tool-slug" className={inputCls} value={form.slug} onChange={(e) => set('slug', e.target.value)} {...fieldProps('slug')} />
              {fieldError('slug')}
            </div>
          )}

          <div className="space-y-1">
            <label htmlFor="tool-one-liner" className="font-medium text-ink">One-liner</label>
            <input id="tool-one-liner" className={inputCls} maxLength={160} value={form.one_liner} onChange={(e) => set('one_liner', e.target.value)} {...fieldProps('one_liner')} />
            {fieldError('one_liner')}
          </div>

          <div className="space-y-1">
            <label htmlFor="tool-description" className="font-medium text-ink">
              Description <span className="font-normal text-ink-subtle">(optional)</span>
            </label>
            <textarea id="tool-description" rows={3} className={`${inputCls} resize-none`} maxLength={1000} value={form.description} onChange={(e) => set('description', e.target.value)} {...fieldProps('description')} />
            {fieldError('description')}
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1">
              <label htmlFor="tool-category" className="font-medium text-ink">Category</label>
              <select id="tool-category" className={inputCls} value={form.category} onChange={(e) => set('category', e.target.value)} {...fieldProps('category')}>
                {categories.map((c) => (
                  <option key={c.key} value={c.key}>{c.label}</option>
                ))}
              </select>
              {fieldError('category')}
            </div>
            <div className="space-y-1">
              <label htmlFor="tool-price" className="font-medium text-ink">Price</label>
              <select id="tool-price" className={inputCls} value={form.price} onChange={(e) => set('price', e.target.value as ToolPrice)} {...fieldProps('price')}>
                {(Object.keys(TOOL_PRICE_LABELS) as ToolPrice[]).map((p) => (
                  <option key={p} value={p}>{TOOL_PRICE_LABELS[p]}</option>
                ))}
              </select>
              {fieldError('price')}
            </div>
          </div>

          <div className="space-y-1">
            <label htmlFor="tool-url" className="font-medium text-ink">Link</label>
            <input id="tool-url" type="url" className={inputCls} maxLength={500} value={form.url} onChange={(e) => set('url', e.target.value)} {...fieldProps('url')} />
            {fieldError('url')}
          </div>

          <div className="space-y-1">
            <label htmlFor="tool-maker" className="font-medium text-ink">
              Maker line <span className="font-normal text-ink-subtle">(optional, e.g. &ldquo;by Beyric&rdquo;)</span>
            </label>
            <input id="tool-maker" className={inputCls} maxLength={60} value={form.maker} onChange={(e) => set('maker', e.target.value)} {...fieldProps('maker')} />
            {fieldError('maker')}
          </div>

          <div className="space-y-1">
            <label htmlFor="tool-connect" className="font-medium text-ink">Connect</label>
            <select id="tool-connect" className={inputCls} value={form.connect_route} onChange={(e) => set('connect_route', e.target.value)} {...fieldProps('connect_route')}>
              <option value="">None</option>
              {TOOL_CONNECT_ROUTES.map((r) => (
                <option key={r.route} value={r.route}>{`${r.route} (${r.label})`}</option>
              ))}
            </select>
            {fieldError('connect_route')}
          </div>

          <div className="space-y-2">
            <label className="flex items-center gap-2 text-ink">
              <input type="checkbox" checked={form.featured} onChange={(e) => set('featured', e.target.checked)} />
              Featured (listed first)
            </label>
            <label className="flex items-center gap-2 text-ink">
              <input type="checkbox" checked={form.earns_commission} onChange={(e) => set('earns_commission', e.target.checked)} />
              Earns Cofoundaz a commission (the card says so)
            </label>
          </div>

          <div className="space-y-1 pt-2 border-t border-line">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="tool-reason" className="font-medium text-ink text-sm">
                Reason <span className="text-danger-700">*</span>
              </label>
              <span className={trimmedReason.length >= 10 && trimmedReason.length <= 500 ? 'text-success-700' : 'text-ink-subtle'}>
                {trimmedReason.length}/500 (min 10)
              </span>
            </div>
            <textarea
              id="tool-reason"
              rows={2}
              maxLength={500}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="Why this change (10-500 characters). It is recorded in the audit log."
              className={`${inputCls} resize-none`}
              {...fieldProps('reason')}
            />
            {fieldError('reason')}
          </div>

          {tool && !hasChanges && <p className="text-xs text-ink-subtle">No changes yet.</p>}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              disabled={submitting}
              className="px-4 py-2 rounded-input text-sm text-ink-muted hover:bg-surface-subtle disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={!canSubmit}
              className="px-4 py-2 rounded-input text-sm font-medium bg-brand-600 text-white hover:bg-brand-hover disabled:opacity-40 disabled:cursor-not-allowed"
            >
              {submitting ? 'Saving…' : tool ? 'Save changes' : 'Add tool'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
