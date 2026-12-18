import React from 'react';
import '@testing-library/jest-dom/vitest';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import ToolsPage from './page';
import * as toolsApi from '@/lib/api/tools';
import { ApiError } from '@/lib/api/client';
import listFounder from '@/test/fixtures/tools/list_founder.json';
import listPayments from '@/test/fixtures/tools/list_category_payments.json';
import listZoom from '@/test/fixtures/tools/list_search_zoom.json';
import listEmpty from '@/test/fixtures/tools/list_search_empty.json';
import signedOut401 from '@/test/fixtures/tools/list_signed_out_401.json';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn() }), usePathname: () => '/tools' }));
let role: string | null = 'founder';
vi.mock('@/components/workspace-context', () => ({ useWorkspace: () => ({ role }) }));
vi.mock('@/components/shell-top-bar', () => ({
  ShellTopBar: ({ title }: { title: string }) => <div data-testid="shell-top-bar">{title}</div>,
}));

const FOUNDER = listFounder.data as unknown as toolsApi.ToolsList;
const PAYMENTS = listPayments.data as unknown as toolsApi.ToolsList;
const ZOOM = listZoom.data as unknown as toolsApi.ToolsList;
const EMPTY = listEmpty.data as unknown as toolsApi.ToolsList;

const card = (name: string) => screen.getByRole('article', { name });

describe('Tools page (bodies from the API live captures)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    role = 'founder';
  });

  it('shows the title, subtitle, chips from the API and the Featured row first', async () => {
    vi.spyOn(toolsApi, 'listTools').mockResolvedValue(FOUNDER);
    render(<ToolsPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Tools' })).toBeInTheDocument();
    expect(screen.getByText('Tools startups use, in one place. Free to browse.')).toBeInTheDocument();

    await screen.findByRole('article', { name: 'Luran AI' });
    const chips = within(screen.getByRole('group', { name: 'Filter by category' })).getAllByRole('button');
    expect(chips.map((c) => c.textContent)).toEqual(['All', ...FOUNDER.categories.map((c) => c.label)]);

    const featured = screen.getByRole('region', { name: 'Featured' });
    expect(within(featured).getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual([
      'Luran AI',
      'Beyric Note Taker',
    ]);
    const more = screen.getByRole('region', { name: 'More tools' });
    expect(within(more).getAllByRole('article')).toHaveLength(3);
  });

  it('draws a card: initials, price label, category, one-liner, maker line; never "built by Cofoundaz"', async () => {
    vi.spyOn(toolsApi, 'listTools').mockResolvedValue(FOUNDER);
    render(<ToolsPage />);
    const luran = await screen.findByRole('article', { name: 'Luran AI' });
    expect(within(luran).getByText('LA')).toBeInTheDocument();
    expect(within(luran).getByText('Featured')).toBeInTheDocument();
    expect(within(luran).getByText('by Beyric')).toBeInTheDocument();
    expect(within(luran).getByText('Paid')).toBeInTheDocument();
    expect(within(luran).getByText('Customer support')).toBeInTheDocument();
    expect(within(luran).getByText(FOUNDER.tools[0].one_liner)).toBeInTheDocument();
    expect(within(card('GitHub')).getByText('Free plan')).toBeInTheDocument();
    expect(within(card('GitHub')).queryByText('Featured')).toBeNull();
    expect(document.body.textContent).not.toMatch(/built by cofoundaz/i);
    // no tool in the seed earns a commission
    expect(screen.queryByText('Cofoundaz may earn a commission')).toBeNull();
  });

  it('Visit opens the URL in a new tab safely and fires a visit click', async () => {
    vi.spyOn(toolsApi, 'listTools').mockResolvedValue(FOUNDER);
    const click = vi.spyOn(toolsApi, 'recordToolClick').mockImplementation(() => undefined);
    render(<ToolsPage />);
    await screen.findByRole('article', { name: 'Luran AI' });
    const visit = within(card('Luran AI')).getByRole('link', { name: 'Visit Luran AI (opens in a new tab)' });
    expect(visit).toHaveAttribute('href', 'https://www.luranai.com');
    expect(visit).toHaveAttribute('target', '_blank');
    expect(visit).toHaveAttribute('rel', 'noopener noreferrer');
    fireEvent.click(visit);
    expect(click).toHaveBeenCalledWith(FOUNDER.tools[0].id, 'visit');
  });

  it('Connect shows only where connect_route is set, links in-app and fires a connect click', async () => {
    vi.spyOn(toolsApi, 'listTools').mockResolvedValue(FOUNDER);
    const click = vi.spyOn(toolsApi, 'recordToolClick').mockImplementation(() => undefined);
    render(<ToolsPage />);
    await screen.findByRole('article', { name: 'Paystack' });
    expect(within(card('GitHub')).queryByRole('link', { name: /Connect/ })).toBeNull();
    const connect = within(card('Paystack')).getByRole('link', { name: 'Connect Paystack' });
    expect(connect).toHaveAttribute('href', '/finance/integrations');
    expect(connect).not.toHaveAttribute('target');
    fireEvent.click(connect);
    const paystack = FOUNDER.tools.find((t) => t.name === 'Paystack')!;
    expect(click).toHaveBeenCalledWith(paystack.id, 'connect');
  });

  it.each([
    ['team_member', true],
    ['accountant', true],
    ['mentor', false],
    ['investor', false],
    ['legal_advisor', false],
  ])('Connect follows Finance access: %s sees it = %s (walk finding 1)', async (r, shown) => {
    role = r;
    vi.spyOn(toolsApi, 'listTools').mockResolvedValue(FOUNDER);
    render(<ToolsPage />);
    const paystack = await screen.findByRole('article', { name: 'Paystack' });
    expect(within(paystack).queryByRole('link', { name: 'Connect Paystack' }) !== null).toBe(shown);
    expect(within(paystack).getByRole('link', { name: /Visit Paystack/ })).toBeInTheDocument();
  });

  it('shows the commission note when earns_commission is true', async () => {
    const tools = [{ ...FOUNDER.tools[2], earns_commission: true }];
    vi.spyOn(toolsApi, 'listTools').mockResolvedValue({ ...FOUNDER, tools });
    render(<ToolsPage />);
    const gh = await screen.findByRole('article', { name: 'GitHub' });
    expect(within(gh).getByText('Cofoundaz may earn a commission')).toBeInTheDocument();
  });

  it('a category chip refetches with that category', async () => {
    const spy = vi.spyOn(toolsApi, 'listTools').mockResolvedValueOnce(FOUNDER).mockResolvedValueOnce(PAYMENTS);
    render(<ToolsPage />);
    await screen.findByRole('article', { name: 'Luran AI' });
    fireEvent.click(screen.getByRole('button', { name: 'Payments' }));
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith({ category: 'payments', q: '' }));
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Luran AI' })).toBeNull());
    expect(screen.getByRole('button', { name: 'Payments' })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.queryByRole('region', { name: 'Featured' })).toBeNull();
    expect(screen.getAllByRole('article').map((a) => a.getAttribute('aria-label'))).toEqual(['Paystack', 'Flutterwave']);
  });

  it('search is debounced and sends q', async () => {
    const spy = vi.spyOn(toolsApi, 'listTools').mockResolvedValueOnce(FOUNDER).mockResolvedValue(ZOOM);
    render(<ToolsPage />);
    await screen.findByRole('article', { name: 'Luran AI' });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tools' }), { target: { value: 'zoom' } });
    await waitFor(() => expect(spy).toHaveBeenLastCalledWith({ category: null, q: 'zoom' }));
    await waitFor(() => expect(screen.queryByRole('article', { name: 'Luran AI' })).toBeNull());
    expect(screen.getByRole('article', { name: 'Beyric Note Taker' })).toBeInTheDocument();
  });

  it('no match shows the empty state, keeps the chips, and Clear filters resets', async () => {
    const spy = vi.spyOn(toolsApi, 'listTools').mockResolvedValueOnce(FOUNDER).mockResolvedValueOnce(EMPTY).mockResolvedValue(FOUNDER);
    render(<ToolsPage />);
    await screen.findByRole('article', { name: 'Luran AI' });
    fireEvent.change(screen.getByRole('searchbox', { name: 'Search tools' }), { target: { value: 'nothing-like-this' } });
    expect(await screen.findByText('No tools match your search.')).toBeInTheDocument();
    expect(screen.getByRole('group', { name: 'Filter by category' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    await screen.findByRole('article', { name: 'Luran AI' });
    expect(spy).toHaveBeenLastCalledWith({ category: null, q: '' });
    expect(screen.getByRole('searchbox', { name: 'Search tools' })).toHaveValue('');
  });

  it('shows the loading state, then an error with the API message and a retry', async () => {
    let reject!: (e: unknown) => void;
    const spy = vi
      .spyOn(toolsApi, 'listTools')
      .mockImplementationOnce(() => new Promise((_, r) => (reject = r)))
      .mockResolvedValue(FOUNDER);
    render(<ToolsPage />);
    expect(screen.getByLabelText('Loading tools')).toBeInTheDocument();
    reject(new ApiError(401, 'Unauthorized', signedOut401));
    expect(await screen.findByRole('alert')).toHaveTextContent('Not authenticated.');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    await screen.findByRole('article', { name: 'Luran AI' });
    expect(spy).toHaveBeenCalledTimes(2);
  });
});
