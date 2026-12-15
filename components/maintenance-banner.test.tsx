import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, act, waitFor } from '@testing-library/react';
import React from 'react';
import { MaintenanceBanner } from './maintenance-banner';
import { reportMaintenanceBlocked, resetMaintenanceForTests, getMaintenance } from '@/lib/maintenance';
import statusOn from '@/test/fixtures/admin/admin_danger_zone/status_on.json';
import statusOff from '@/test/fixtures/admin/admin_danger_zone/status_off.json';

const json = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

describe('MaintenanceBanner', () => {
  const fetchMock = vi.fn();
  beforeEach(() => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    resetMaintenanceForTests();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    fetchMock.mockReset();
  });

  it('shows the API message when maintenance is on, and nothing when off', async () => {
    fetchMock.mockImplementation(async () => json(statusOff));
    render(<MaintenanceBanner />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    expect(screen.queryByTestId('maintenance-banner')).not.toBeInTheDocument();
  });

  it('appears within 60 seconds without a reload, and disappears when switched off', async () => {
    fetchMock.mockImplementation(async () => json(statusOff));
    render(<MaintenanceBanner />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    fetchMock.mockImplementation(async () => json(statusOn));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(await screen.findByTestId('maintenance-banner')).toHaveTextContent(statusOn.data.maintenance.message);
    fetchMock.mockImplementation(async () => json(statusOff));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    await waitFor(() => expect(screen.queryByTestId('maintenance-banner')).not.toBeInTheDocument());
  });

  it('shows at once on a blocked save, has no dismiss control, and survives a failed status check', async () => {
    fetchMock.mockRejectedValue(new Error('offline'));
    render(<MaintenanceBanner />);
    act(() => reportMaintenanceBlocked('Back by 10:00 WAT'));
    expect(screen.getByTestId('maintenance-banner')).toHaveTextContent('Back by 10:00 WAT');
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(60_000);
    });
    expect(getMaintenance().enabled).toBe(true);
    expect(screen.getByTestId('maintenance-banner')).toBeInTheDocument();
  });

  it('a status check that started before a blocked save cannot hide the banner', async () => {
    let release: (r: Response) => void = () => {};
    fetchMock.mockImplementation(() => new Promise<Response>((res) => (release = res)));
    render(<MaintenanceBanner />);
    await waitFor(() => expect(fetchMock).toHaveBeenCalled());
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5);
    });
    act(() => reportMaintenanceBlocked('Back soon'));
    await act(async () => {
      release(json(statusOff));
      await vi.advanceTimersByTimeAsync(5);
    });
    expect(screen.getByTestId('maintenance-banner')).toBeInTheDocument();
  });
});
