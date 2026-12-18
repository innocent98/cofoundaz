'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { AlertCircle, ArrowRight, ExternalLink, Search, Star, Wrench } from 'lucide-react';
import { ShellTopBar } from '@/components/shell-top-bar';
import { ToolLogo } from '@/components/tools/tool-logo';
import { formatApiErrorMessage } from '@/lib/api/client';
import { useWorkspace } from '@/components/workspace-context';
import { canOpenPath } from '@/lib/nav-access';
import {
  listTools,
  recordToolClick,
  TOOL_PRICE_LABELS,
  type Tool,
  type ToolCategory,
} from '@/lib/api/tools';

// Tools directory (D-TOOL-1..7). Every signed-in role sees the same list; no workspace is needed.
// Featured tools carry the maker line staff typed ("by Beyric"). Never claim Cofoundaz built a tool (D-TOOL-4).

const SEARCH_DEBOUNCE_MS = 300;

export default function ToolsPage(): React.JSX.Element {
  const { role } = useWorkspace();
  const [tools, setTools] = useState<Tool[]>([]);
  const [categories, setCategories] = useState<ToolCategory[]>([]);
  const [category, setCategory] = useState<string | null>(null);
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);

  useEffect(() => {
    const t = setTimeout(() => setDebouncedQuery(query.trim()), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(t);
  }, [query]);

  const load = useCallback(async (cat: string | null, q: string) => {
    const id = ++requestRef.current;
    setLoading(true);
    setError(null);
    try {
      const res = await listTools({ category: cat, q });
      if (id !== requestRef.current) return;
      setTools(res.tools);
      setCategories(res.categories);
    } catch (err) {
      if (id !== requestRef.current) return;
      setError(formatApiErrorMessage(err, "Couldn't load tools. Try again."));
    } finally {
      if (id === requestRef.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    // Fetch-on-filter-change: load() sets its own loading/error state.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load(category, debouncedQuery);
  }, [load, category, debouncedQuery]);

  const featured = tools.filter((t) => t.featured);
  const others = tools.filter((t) => !t.featured);
  const filtered = Boolean(category || debouncedQuery);

  return (
    <div className="flex flex-col min-h-full w-full bg-surface-subtle">
      <ShellTopBar title="Tools" />

      <main className="w-full max-w-6xl mx-auto px-4 md:px-6 py-6 md:py-8 space-y-6">
        <header className="space-y-1">
          <h1 className="text-2xl md:text-3xl font-display font-semibold text-ink">Tools</h1>
          <p className="text-sm text-ink-muted">Tools startups use, in one place. Free to browse.</p>
        </header>

        <div className="space-y-3">
          <div className="relative w-full md:max-w-md">
            <Search className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-ink-subtle" aria-hidden="true" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              maxLength={80}
              placeholder="Search tools"
              aria-label="Search tools"
              className="w-full pl-9 pr-3 py-2 text-sm bg-surface border border-line rounded-input text-ink placeholder:text-ink-subtle focus:outline-none focus:ring-1 focus:ring-brand-600"
            />
          </div>

          {categories.length > 0 && (
            <div role="group" aria-label="Filter by category" className="flex gap-2 overflow-x-auto pb-1 md:flex-wrap md:overflow-visible">
              <CategoryChip label="All" active={category === null} onClick={() => setCategory(null)} />
              {categories.map((c) => (
                <CategoryChip key={c.key} label={c.label} active={category === c.key} onClick={() => setCategory(c.key)} />
              ))}
            </div>
          )}
        </div>

        {error ? (
          <div role="alert" className="flex flex-col items-start gap-3 p-4 bg-danger-50 border border-danger-200 rounded-card text-sm text-danger-700">
            <div className="flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
              <p>{error}</p>
            </div>
            <button
              type="button"
              onClick={() => void load(category, debouncedQuery)}
              className="px-3 py-1.5 text-xs font-semibold rounded-input bg-surface border border-danger-200 text-danger-700 hover:bg-danger-100"
            >
              Try again
            </button>
          </div>
        ) : loading && tools.length === 0 ? (
          <div aria-busy="true" aria-label="Loading tools" className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[0, 1, 2, 3, 4, 5].map((i) => (
              <div key={i} className="h-48 bg-surface border border-line rounded-card animate-pulse" />
            ))}
          </div>
        ) : tools.length === 0 ? (
          <div className="flex flex-col items-center text-center gap-2 py-16 px-4 bg-surface border border-line rounded-card">
            <Wrench className="w-8 h-8 text-ink-subtle" aria-hidden="true" />
            <p className="text-sm font-semibold text-ink">{filtered ? 'No tools match your search.' : 'No tools listed yet.'}</p>
            {filtered && (
              <button
                type="button"
                onClick={() => {
                  setQuery('');
                  setDebouncedQuery('');
                  setCategory(null);
                }}
                className="text-xs font-semibold text-brand-700 hover:underline"
              >
                Clear filters
              </button>
            )}
          </div>
        ) : (
          <div className={`space-y-8 ${loading ? 'opacity-60' : ''}`} aria-busy={loading}>
            {featured.length > 0 && (
              <section aria-labelledby="tools-featured" className="space-y-3">
                <h2 id="tools-featured" className="text-sm font-semibold uppercase tracking-wider text-ink-muted">
                  Featured
                </h2>
                <ul className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {featured.map((t) => (
                    <li key={t.id}>
                      <ToolCard tool={t} canConnect={Boolean(t.connect_route && canOpenPath(t.connect_route, role))} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
            {others.length > 0 && (
              <section aria-labelledby="tools-all" className="space-y-3">
                <h2 id="tools-all" className="text-sm font-semibold uppercase tracking-wider text-ink-muted">
                  {featured.length > 0 ? 'More tools' : 'Tools'}
                </h2>
                <ul className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {others.map((t) => (
                    <li key={t.id}>
                      <ToolCard tool={t} canConnect={Boolean(t.connect_route && canOpenPath(t.connect_route, role))} />
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </div>
        )}
      </main>
    </div>
  );
}

function CategoryChip({ label, active, onClick }: { label: string; active: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`shrink-0 whitespace-nowrap px-3 py-1.5 rounded-full text-xs font-medium border transition-colors ${
        active
          ? 'bg-brand-600 border-brand-600 text-white'
          : 'bg-surface border-line text-ink-muted hover:text-ink hover:border-brand-600'
      }`}
    >
      {label}
    </button>
  );
}

/** Connect shows only when the viewer's role can open its route (a mentor can't open Finance). */
function ToolCard({ tool, canConnect }: { tool: Tool; canConnect: boolean }) {
  return (
    <article
      aria-label={tool.name}
      className="h-full flex flex-col gap-3 p-4 bg-surface border border-line rounded-card shadow-card"
    >
      <div className="flex items-start gap-3">
        <ToolLogo name={tool.name} logoUrl={tool.logo_url} />
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-ink break-words">{tool.name}</h3>
            {tool.featured && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-accent-100 text-accent-800">
                <Star className="w-3 h-3" aria-hidden="true" />
                Featured
              </span>
            )}
          </div>
          {tool.maker && <p className="text-xs text-ink-muted">{tool.maker}</p>}
          <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
            <span className="px-2 py-0.5 rounded-full bg-surface-subtle border border-line text-ink font-medium">
              {TOOL_PRICE_LABELS[tool.price] ?? tool.price}
            </span>
            <span className="text-ink-muted">{tool.category_label}</span>
          </div>
        </div>
      </div>

      <p className="text-sm text-ink-muted leading-relaxed flex-1">{tool.one_liner}</p>

      {tool.earns_commission && <p className="text-[11px] text-ink-subtle">Cofoundaz may earn a commission</p>}

      <div className="flex flex-wrap items-center gap-2 pt-1">
        <a
          href={tool.url}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => recordToolClick(tool.id, 'visit')}
          aria-label={`Visit ${tool.name} (opens in a new tab)`}
          className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-input bg-brand-600 text-white hover:bg-brand-hover"
        >
          Visit
          <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
        </a>
        {canConnect && tool.connect_route && (
          <Link
            href={tool.connect_route}
            onClick={() => recordToolClick(tool.id, 'connect')}
            aria-label={`Connect ${tool.name}`}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-semibold rounded-input border border-brand-600 text-brand-700 hover:bg-brand-50"
          >
            Connect
            <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
          </Link>
        )}
      </div>
    </article>
  );
}
