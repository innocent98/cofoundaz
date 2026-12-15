import { describe, expect, it, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import React from 'react';
import { SuperAdminBillingView } from './super-admin-billing-view';
import * as admin from '@/lib/api/admin';
import * as billing from '@/lib/api/billing';
import { ApiError } from '@/lib/api/client';
// Verbatim captures from cofoundaz-api/e2e/_captures/admin_staff and admin_billing.
import plansCap from '@/test/fixtures/admin/admin_staff/staff_billing_plans.json';
import overviewCap from '@/test/fixtures/admin/admin_billing/overview.json';

const PLANS = plansCap.data as unknown as billing.PlansPayload;
// The captured workspace is on a paid plan (Comp plan is refused there), so show it with no subscription.
const DETAIL = { ...overviewCap.data, subscription: null } as unknown as admin.SuperAdminBillingDetail;

async function pickWorkspace() {
  vi.spyOn(admin, 'getAdminWorkspaces').mockResolvedValue({
    workspaces: [{ id: DETAIL.workspace.id, name: DETAIL.workspace.name }],
  } as unknown as Awaited<ReturnType<typeof admin.getAdminWorkspaces>>);
  vi.spyOn(admin, 'getSuperAdminBilling').mockResolvedValue(DETAIL);
  render(<SuperAdminBillingView onAccessLost={vi.fn()} />);
  fireEvent.change(screen.getByRole('textbox'), { target: { value: 'Pay' } });
  fireEvent.click(await screen.findByText('PayCo'));
  return screen.findByRole('button', { name: /Comp plan/ });
}

describe('SuperAdminBillingView comp plan options', () => {
  beforeEach(() => vi.restoreAllMocks());

  it('reads the paid plans from GET /billing/plans (staff get 200) and lists only paid ones', async () => {
    const spy = vi.spyOn(billing, 'getPlans').mockResolvedValue(PLANS);
    const comp = await pickWorkspace();
    await waitFor(() => expect(comp).toBeEnabled());
    expect(spy).toHaveBeenCalledTimes(1);
    fireEvent.click(comp);
    const select = await screen.findByLabelText('Plan');
    const options = Array.from(select.querySelectorAll('option')).map((o) => o.getAttribute('value'));
    expect(options).toEqual(['growth', 'scale']);
  });

  it('keeps Comp plan disabled, with a reason, when the plan list fails to load', async () => {
    vi.spyOn(billing, 'getPlans').mockRejectedValue(new ApiError(500, 'err', null));
    const comp = await pickWorkspace();
    await waitFor(() => expect(comp).toHaveAttribute('title', expect.stringContaining("Couldn't load the plan list")));
    expect(comp).toBeDisabled();
  });
});
