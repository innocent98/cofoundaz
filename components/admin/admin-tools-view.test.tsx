import React from 'react';
import '@testing-library/jest-dom/vitest';
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';
import { AdminToolsView } from './admin-tools-view';
import * as toolsApi from '@/lib/api/tools';
import { ApiError } from '@/lib/api/client';
import type { AdminMeResponse } from '@/lib/api/admin';
import adminListJson from '@/test/fixtures/tools/admin_list.json';
import create201 from '@/test/fixtures/tools/admin_create_201.json';
import patch200 from '@/test/fixtures/tools/admin_patch_200.json';
import hide200 from '@/test/fixtures/tools/admin_hide_200.json';
import logo200 from '@/test/fixtures/tools/admin_logo_200.json';
import orderMismatch from '@/test/fixtures/tools/admin_order_mismatch_422.json';
import order200 from '@/test/fixtures/tools/admin_order_200.json';
import notHttps from '@/test/fixtures/tools/admin_create_url_not_https_422.json';
import makerCofoundaz from '@/test/fixtures/tools/admin_create_maker_names_cofoundaz_422.json';
import dupName from '@/test/fixtures/tools/admin_create_duplicate_name_409.json';
import without403 from '@/test/fixtures/tools/admin_list_without_moderation_403.json';
import nonStaff404 from '@/test/fixtures/tools/admin_list_non_staff_404.json';
import logoSvg422 from '@/test/fixtures/tools/admin_logo_svg_422.json';

type AdminTool = toolsApi.AdminTool;
const LIST = adminListJson.data as unknown as toolsApi.AdminToolsList;
const CREATED = create201.data as unknown as AdminTool;
const HIDDEN = hide200.data as unknown as AdminTool;
const me: AdminMeResponse = { user_id: 'mod-1', role: 'admin', scopes: ['moderation'], email: 'mod@example.com' };
const REASON = 'Founders asked for an issue tracker';
const REASON_PLACEHOLDER = /State the internal reason for this decision/i;

const tool = (name: string) => LIST.tools.find((t) => t.name === name)!;
const row = (name: string) => screen.getByRole('row', { name: new RegExp(`^${name}`) });

async function renderView(list: toolsApi.AdminToolsList = LIST) {
  vi.spyOn(toolsApi, 'listAdminTools').mockResolvedValue(list);
  const onPotentialRevoke = vi.fn(() => false);
  render(<AdminToolsView adminMe={me} onPotentialRevoke={onPotentialRevoke} />);
  await screen.findByRole('row', { name: /^Paystack/ });
  return { onPotentialRevoke };
}

async function confirmWithReason(buttonName: string, reason = 'Reason long enough here') {
  fireEvent.change(await screen.findByPlaceholderText(REASON_PLACEHOLDER), { target: { value: reason } });
  fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: buttonName }));
}

function fillCreateForm() {
  const d = screen.getByRole('dialog', { name: 'Add tool' });
  fireEvent.change(within(d).getByLabelText('Name'), { target: { value: 'Linear' } });
  fireEvent.change(within(d).getByLabelText('One-liner'), { target: { value: 'Track issues and plan sprints with your team.' } });
  fireEvent.change(within(d).getByLabelText('Category'), { target: { value: 'productivity' } });
  fireEvent.change(within(d).getByLabelText('Price'), { target: { value: 'free_plan' } });
  fireEvent.change(within(d).getByLabelText('Link'), { target: { value: 'https://linear.app' } });
  return d;
}

describe('AdminToolsView (bodies from the API live captures)', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  it('lists every tool with category, price, featured, active and 7d / 30d / all clicks', async () => {
    await renderView();
    const paystack = row('Paystack');
    expect(within(paystack).getByText('Payments')).toBeInTheDocument();
    expect(within(paystack).getByText('Paid')).toBeInTheDocument();
    expect(within(paystack).getByText('Shown')).toBeInTheDocument();
    expect(within(paystack).getByText('2 / 2 / 2')).toBeInTheDocument();
    expect(within(row('Luran AI')).getByText('Featured')).toBeInTheDocument();
    expect(within(row('Luran AI')).getByText('by Beyric')).toBeInTheDocument();
    const names = screen.getAllByRole('row').slice(1).map((r) => within(r).getByRole('rowheader').querySelector('p')?.textContent);
    expect(names).toEqual(['Luran AI', 'Beyric Note Taker', 'GitHub', 'Paystack', 'Flutterwave']);
  });

  it('adds a tool with a reason; Add is disabled until the reason has 10 characters', async () => {
    await renderView();
    const create = vi.spyOn(toolsApi, 'createAdminTool').mockResolvedValue(CREATED);
    fireEvent.click(screen.getByRole('button', { name: 'Add tool' }));
    const d = fillCreateForm();
    const submit = within(d).getByRole('button', { name: 'Add tool' });
    fireEvent.change(within(d).getByLabelText(/Reason/), { target: { value: 'too short' } });
    expect(submit).toBeDisabled();
    fireEvent.change(within(d).getByLabelText(/Reason/), { target: { value: REASON } });
    expect(submit).toBeEnabled();
    fireEvent.click(submit);
    await waitFor(() =>
      expect(create).toHaveBeenCalledWith(
        {
          name: 'Linear',
          one_liner: 'Track issues and plan sprints with your team.',
          category: 'productivity',
          price: 'free_plan',
          url: 'https://linear.app',
          featured: false,
          earns_commission: false,
        },
        REASON
      )
    );
    expect(await screen.findByRole('row', { name: /^Linear de2c01/ })).toBeInTheDocument();
    expect(screen.getByRole('status')).toHaveTextContent('Linear de2c01 added. Your reason is recorded in the audit log.');
  });

  it.each([
    ['url not https', 422, notHttps, 'Link', 'The link must start with https://.'],
    ['maker names Cofoundaz', 422, makerCofoundaz, /Maker line/, "The maker line can't name Cofoundaz as the maker."],
    ['duplicate name', 409, dupName, 'Name', 'A tool with that name is already listed.'],
  ])('shows the API error for %s against its field', async (_n, status, body, label, message) => {
    await renderView();
    vi.spyOn(toolsApi, 'createAdminTool').mockRejectedValue(new ApiError(status, '', body));
    fireEvent.click(screen.getByRole('button', { name: 'Add tool' }));
    const d = fillCreateForm();
    fireEvent.change(within(d).getByLabelText(/Reason/), { target: { value: REASON } });
    fireEvent.click(within(d).getByRole('button', { name: 'Add tool' }));
    const input = await waitFor(() => {
      const el = within(d).getByLabelText(label);
      expect(el).toHaveAttribute('aria-invalid', 'true');
      return el;
    });
    expect(document.getElementById(input.getAttribute('aria-describedby')!)).toHaveTextContent(message);
  });

  it('edit sends only what changed, and Save stays off until something changes', async () => {
    await renderView();
    const patch = vi.spyOn(toolsApi, 'updateAdminTool').mockResolvedValue({ ...tool('GitHub'), price: 'paid', updated_at: patch200.data.updated_at });
    fireEvent.click(screen.getByRole('button', { name: 'Edit GitHub' }));
    const d = screen.getByRole('dialog', { name: 'Edit GitHub' });
    fireEvent.change(within(d).getByLabelText(/Reason/), { target: { value: 'GitHub dropped its free plan' } });
    expect(within(d).getByRole('button', { name: 'Save changes' })).toBeDisabled();
    expect(within(d).getByText('No changes yet.')).toBeInTheDocument();
    fireEvent.change(within(d).getByLabelText('Price'), { target: { value: 'paid' } });
    fireEvent.change(within(d).getByLabelText('Connect'), { target: { value: '/finance/integrations' } });
    fireEvent.click(within(d).getByRole('button', { name: 'Save changes' }));
    await waitFor(() =>
      expect(patch).toHaveBeenCalledWith(
        tool('GitHub').id,
        { price: 'paid', connect_route: '/finance/integrations' },
        'GitHub dropped its free plan'
      )
    );
    await waitFor(() => expect(within(row('GitHub')).getByText('Paid')).toBeInTheDocument());
  });

  it('hide asks for a reason, warns it leaves every user page, then shows Hidden', async () => {
    await renderView();
    const hide = vi.spyOn(toolsApi, 'setAdminToolActive').mockResolvedValue({ ...tool('GitHub'), active: false, updated_at: HIDDEN.updated_at });
    fireEvent.click(screen.getByRole('button', { name: 'Hide GitHub' }));
    expect(screen.getByRole('dialog')).toHaveTextContent("Hiding removes GitHub from every user's Tools page at once.");
    await confirmWithReason('Hide tool', 'Link is broken this week');
    await waitFor(() => expect(hide).toHaveBeenCalledWith(tool('GitHub').id, false, 'Link is broken this week'));
    await waitFor(() => expect(within(row('GitHub')).getByText('Hidden')).toBeInTheDocument());
    expect(screen.getByRole('button', { name: 'Show GitHub' })).toBeInTheDocument();
  });

  it('reorders within a group, sending every id; featured cannot cross into the rest', async () => {
    await renderView();
    expect(screen.getByRole('button', { name: 'Move Luran AI up' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move Beyric Note Taker down' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Move GitHub up' })).toBeDisabled();
    const reorder = vi.spyOn(toolsApi, 'reorderAdminTools').mockResolvedValue(order200.data.tools as unknown as AdminTool[]);
    fireEvent.click(screen.getByRole('button', { name: 'Move GitHub down' }));
    await confirmWithReason('Save order', 'Payments matter more to founders');
    const ids = ['Luran AI', 'Beyric Note Taker', 'Paystack', 'GitHub', 'Flutterwave'].map((n) => tool(n).id);
    await waitFor(() => expect(reorder).toHaveBeenCalledWith(ids, 'Payments matter more to founders'));
    expect(await screen.findByRole('row', { name: /^Linear de2c01/ })).toBeInTheDocument();
  });

  it('a reorder mismatch shows the API message and refetches the list', async () => {
    await renderView();
    vi.spyOn(toolsApi, 'reorderAdminTools').mockRejectedValue(new ApiError(422, '', orderMismatch));
    fireEvent.click(screen.getByRole('button', { name: 'Move Paystack up' }));
    await confirmWithReason('Save order');
    expect(await within(screen.getByRole('dialog')).findByRole('alert')).toHaveTextContent(
      "Send every tool's id exactly once, hidden tools included. Refresh and try again."
    );
    expect(toolsApi.listAdminTools).toHaveBeenCalledTimes(2);
  });

  it('logo: an SVG is refused in the browser with the API copy; a PNG uploads with a reason', async () => {
    await renderView();
    const upload = vi.spyOn(toolsApi, 'uploadAdminToolLogo').mockResolvedValue({ ...tool('GitHub'), logo_url: logo200.data.logo_url });
    const input = screen.getByTestId('tool-logo-input') as HTMLInputElement;

    fireEvent.click(screen.getByRole('button', { name: 'Upload logo for GitHub' }));
    fireEvent.change(input, { target: { files: [new File(['<svg/>'], 'logo.svg', { type: 'image/svg+xml' })] } });
    expect(screen.getByRole('alert')).toHaveTextContent(`GitHub: ${logoSvg422.error.message}`);
    expect(screen.queryByRole('dialog')).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: 'Upload logo for GitHub' }));
    const png = new File([new Uint8Array([137, 80, 78, 71])], 'logo.png', { type: 'image/png' });
    fireEvent.change(input, { target: { files: [png] } });
    await confirmWithReason('Upload logo', 'New logo from the maker');
    await waitFor(() => expect(upload).toHaveBeenCalledWith(tool('GitHub').id, png, 'New logo from the maker'));
    expect(await screen.findByRole('status')).toHaveTextContent('Logo for GitHub uploaded.');
  });

  it('a 403 on load shows the API message; a hidden 404 goes to onPotentialRevoke', async () => {
    vi.spyOn(toolsApi, 'listAdminTools').mockRejectedValueOnce(new ApiError(403, '', without403));
    render(<AdminToolsView adminMe={me} />);
    expect(await screen.findByRole('alert')).toHaveTextContent("You don't have permission to do that.");

    vi.restoreAllMocks();
    vi.spyOn(toolsApi, 'listAdminTools').mockRejectedValueOnce(new ApiError(404, '', nonStaff404));
    const onPotentialRevoke = vi.fn(() => true);
    render(<AdminToolsView adminMe={me} onPotentialRevoke={onPotentialRevoke} />);
    await waitFor(() => expect(onPotentialRevoke).toHaveBeenCalled());
  });
});
