import { describe, expect, it, vi, beforeEach } from 'vitest';
import * as clientModule from './client';
import { ApiError, formatApiErrorMessage } from './client';
import { apiErrorInfo } from './api-error';
import {
  listTools,
  recordToolClick,
  listAdminTools,
  createAdminTool,
  updateAdminTool,
  setAdminToolActive,
  reorderAdminTools,
  uploadAdminToolLogo,
  toolLogoProblem,
  toolInitials,
  TOOL_PRICE_LABELS,
} from './tools';
import listFounder from '@/test/fixtures/tools/list_founder.json';
import listPayments from '@/test/fixtures/tools/list_category_payments.json';
import listEmpty from '@/test/fixtures/tools/list_search_empty.json';
import adminList from '@/test/fixtures/tools/admin_list.json';
import create201 from '@/test/fixtures/tools/admin_create_201.json';
import patch200 from '@/test/fixtures/tools/admin_patch_200.json';
import hide200 from '@/test/fixtures/tools/admin_hide_200.json';
import show200 from '@/test/fixtures/tools/admin_show_200.json';
import order200 from '@/test/fixtures/tools/admin_order_200.json';
import orderMismatch from '@/test/fixtures/tools/admin_order_mismatch_422.json';
import logo200 from '@/test/fixtures/tools/admin_logo_200.json';
import notHttps from '@/test/fixtures/tools/admin_create_url_not_https_422.json';
import dupName from '@/test/fixtures/tools/admin_create_duplicate_name_409.json';
import nonStaff404 from '@/test/fixtures/tools/admin_list_non_staff_404.json';

describe('tools API (shapes from the API live captures, API PR 290)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('lists tools with no query string, featured first, categories beside tools', async () => {
    const spy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(listFounder as never);
    const res = await listTools();
    expect(spy).toHaveBeenCalledWith('/tools');
    expect(res.tools.map((t) => t.name)).toEqual(['Luran AI', 'Beyric Note Taker', 'GitHub', 'Paystack', 'Flutterwave']);
    expect(res.tools[0]).toMatchObject({ featured: true, maker: 'by Beyric', connect_route: null, logo_url: null });
    expect(res.categories).toHaveLength(14);
  });

  it('sends category and a trimmed q, capped at 80 characters', async () => {
    const spy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(listPayments as never);
    const res = await listTools({ category: 'payments', q: '  pay ' });
    expect(spy).toHaveBeenCalledWith('/tools?category=payments&q=pay');
    expect(res.tools.every((t) => t.connect_route === '/finance/integrations')).toBe(true);

    spy.mockResolvedValue(listEmpty as never);
    await listTools({ q: 'x'.repeat(100) });
    expect(spy).toHaveBeenLastCalledWith(`/tools?q=${'x'.repeat(80)}`);
  });

  it('records a click without awaiting it and swallows a failure', async () => {
    const spy = vi.spyOn(clientModule, 'apiClient').mockRejectedValue(new ApiError(404, 'Not Found', {}));
    expect(recordToolClick('t-1', 'visit')).toBeUndefined();
    expect(spy).toHaveBeenCalledWith('/tools/t-1/click', {
      method: 'POST',
      body: JSON.stringify({ kind: 'visit' }),
      keepalive: true,
    });
    await Promise.resolve();
  });

  it('admin list carries clicks and active', async () => {
    vi.spyOn(clientModule, 'apiClient').mockResolvedValue(adminList as never);
    const res = await listAdminTools();
    expect(res.tools[3]).toMatchObject({ name: 'Paystack', active: true, clicks: { last_7_days: 2, last_30_days: 2, all_time: 2 } });
  });

  it('create, patch, hide, show and logo send the reason and return data', async () => {
    const spy = vi.spyOn(clientModule, 'apiClient');
    spy.mockResolvedValueOnce(create201 as never);
    const created = await createAdminTool(
      { name: 'Linear', one_liner: 'Track issues.', category: 'productivity', price: 'free_plan', url: 'https://linear.app' },
      'Founders asked for an issue tracker'
    );
    expect(created.slug).toBe('linear-de2c01');
    expect(JSON.parse(spy.mock.calls[0][1]!.body as string)).toMatchObject({ name: 'Linear', reason: 'Founders asked for an issue tracker' });

    spy.mockResolvedValueOnce(patch200 as never);
    const patched = await updateAdminTool('id-1', { price: 'paid' }, 'Linear dropped its free plan');
    expect(spy.mock.calls[1][0]).toBe('/admin/tools/id-1');
    expect(spy.mock.calls[1][1]!.method).toBe('PATCH');
    expect(patched.maker).toBe('by Linear Orbit');

    spy.mockResolvedValueOnce(hide200 as never);
    expect((await setAdminToolActive('id-1', false, 'Link is broken today')).active).toBe(false);
    expect(spy.mock.calls[2][0]).toBe('/admin/tools/id-1/hide');
    spy.mockResolvedValueOnce(show200 as never);
    expect((await setAdminToolActive('id-1', true, 'Link works again now')).active).toBe(true);
    expect(spy.mock.calls[3][0]).toBe('/admin/tools/id-1/show');

    spy.mockResolvedValueOnce(logo200 as never);
    const file = new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' });
    const withLogo = await uploadAdminToolLogo('id-1', file, 'New logo from the maker');
    const form = spy.mock.calls[4][1]!.body as FormData;
    expect(form.get('reason')).toBe('New logo from the maker');
    expect(form.get('file')).toBeInstanceOf(File);
    expect(withLogo.logo_url).toContain('.png');
  });

  it('reorder returns data.tools (an array), not one tool', async () => {
    const spy = vi.spyOn(clientModule, 'apiClient').mockResolvedValue(order200 as never);
    const tools = await reorderAdminTools(['a', 'b'], 'Linear belongs near the top');
    expect(spy).toHaveBeenCalledWith('/admin/tools/order', {
      method: 'PUT',
      body: JSON.stringify({ ids: ['a', 'b'], reason: 'Linear belongs near the top' }),
    });
    expect(tools.map((t) => t.name).slice(0, 3)).toEqual(['Luran AI', 'Beyric Note Taker', expect.stringMatching(/^Linear/)]);
  });

  it('error bodies surface the API message and field errors as captured', () => {
    expect(formatApiErrorMessage(new ApiError(422, '', orderMismatch), 'x')).toBe(
      "Send every tool's id exactly once, hidden tools included. Refresh and try again."
    );
    expect(apiErrorInfo(new ApiError(422, '', notHttps), 'x').fieldErrors).toEqual([
      { field: 'url', message: 'The link must start with https://.' },
    ]);
    expect(apiErrorInfo(new ApiError(409, '', dupName), 'x')).toMatchObject({
      code: 'TOOL_NAME_TAKEN',
      message: 'A tool with that name is already listed.',
    });
    expect(nonStaff404).toEqual({ detail: 'Not Found' });
  });

  it('checks the logo in the browser with the API copy', () => {
    const svg = new File(['<svg/>'], 'a.svg', { type: 'image/svg+xml' });
    expect(toolLogoProblem(svg)).toBe('Logo must be a PNG, JPG or WebP image.');
    const big = new File([new Uint8Array(1024 * 1024 + 1)], 'a.png', { type: 'image/png' });
    expect(toolLogoProblem(big)).toBe('Logo must be 1 MB or smaller.');
    expect(toolLogoProblem(new File(['x'], 'a.webp', { type: 'image/webp' }))).toBeNull();
  });

  it('labels and initials', () => {
    expect(TOOL_PRICE_LABELS).toEqual({ free: 'Free', free_plan: 'Free plan', paid: 'Paid' });
    expect(toolInitials('Beyric Note Taker')).toBe('BN');
    expect(toolInitials('GitHub')).toBe('GI');
  });
});
