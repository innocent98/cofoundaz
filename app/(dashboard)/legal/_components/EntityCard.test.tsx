import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import React from 'react';
import { ApiError } from '@/lib/api/client';
import type { LegalEntityState } from '@/lib/api/legal';

const ws = vi.hoisted(() => ({ role: 'founder' as string }));
const api = vi.hoisted(() => ({ getLegalEntity: vi.fn(), saveLegalEntity: vi.fn() }));
const toast = vi.hoisted(() => vi.fn());

vi.mock('@/components/workspace-context', () => ({ useWorkspace: () => ({ role: ws.role, loading: false }) }));
vi.mock('../ToastContext', () => ({ useToast: () => ({ triggerToast: toast }) }));
vi.mock('@/lib/api/legal', async (orig) => ({ ...(await orig<object>()), ...api }));

import { EntityCard } from './EntityCard';

// Option lists and the saved entity as in the API L3-D guide §3 (live captures).
const options = {
  jurisdictions: [{ code: 'NG', name: 'Nigeria' }, { code: 'US-DE', name: 'Delaware, USA' }],
  entity_types: [{ code: 'private_limited', label: 'Private limited company' }, { code: 'c_corp', label: 'C corporation' }],
};
const saved: LegalEntityState = {
  entity: {
    jurisdiction: 'NG', jurisdiction_name: 'Nigeria', entity_type: 'private_limited', entity_type_label: 'Private limited company',
    name: 'Placeholder Startup Ltd', reg_no: 'RC 0000000', formed_on: '2025-03-14', updated_at: '2026-12-17T11:36:58Z',
  },
  options,
};

beforeEach(() => {
  vi.clearAllMocks();
  ws.role = 'founder';
});

describe('Legal entity card', () => {
  it('founder adds the card from empty, sending every field with blanks as null', async () => {
    api.getLegalEntity.mockResolvedValue({ entity: null, options });
    api.saveLegalEntity.mockResolvedValue({ ...saved, entity: { ...saved.entity!, reg_no: null, formed_on: null, name: 'Placeholder Inc' } });
    render(<EntityCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add company details' }));
    fireEvent.change(screen.getByLabelText('Company name'), { target: { value: '  Placeholder Inc ' } });
    fireEvent.change(screen.getByLabelText('Jurisdiction'), { target: { value: 'US-DE' } });
    fireEvent.change(screen.getByLabelText('Entity type'), { target: { value: 'c_corp' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    await waitFor(() =>
      expect(api.saveLegalEntity).toHaveBeenCalledWith({ jurisdiction: 'US-DE', entity_type: 'c_corp', name: 'Placeholder Inc', reg_no: null, formed_on: null }),
    );
    expect(await screen.findByText('Placeholder Inc')).toBeInTheDocument();
    expect(screen.getAllByText('Not added')).toHaveLength(2);
    expect(toast).toHaveBeenCalledWith('Company details saved.');
  });

  it('blocks a blank name before calling the API', async () => {
    api.getLegalEntity.mockResolvedValue({ entity: null, options });
    render(<EntityCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Add company details' }));
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText("Enter the company's registered name.")).toBeInTheDocument();
    expect(api.saveLegalEntity).not.toHaveBeenCalled();
  });

  it('shows the API field error under its field', async () => {
    api.getLegalEntity.mockResolvedValue(saved);
    api.saveLegalEntity.mockRejectedValue(
      new ApiError(422, 'x', {
        error: { code: 'VALIDATION_ERROR', message: "That jurisdiction isn't supported.", field_errors: [{ field: 'jurisdiction', message: "That jurisdiction isn't supported." }] },
      }),
    );
    render(<EntityCard />);
    fireEvent.click(await screen.findByRole('button', { name: 'Edit details' }));
    expect(screen.getByLabelText('Registration number (optional)')).toHaveValue('RC 0000000');
    fireEvent.click(screen.getByRole('button', { name: 'Save details' }));
    expect(await screen.findByText("That jurisdiction isn't supported.")).toBeInTheDocument();
  });

  it('legal advisor reads the card with no edit control', async () => {
    ws.role = 'legal_advisor';
    api.getLegalEntity.mockResolvedValue(saved);
    render(<EntityCard />);
    expect(await screen.findByText('Placeholder Startup Ltd')).toBeInTheDocument();
    expect(screen.getByText('14 Mar 2025')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Edit details' })).toBeNull();
  });

  it('legal advisor sees an empty note, not an add button', async () => {
    ws.role = 'legal_advisor';
    api.getLegalEntity.mockResolvedValue({ entity: null, options });
    render(<EntityCard />);
    expect(await screen.findByText('No company details added yet.')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Add company details' })).toBeNull();
  });

  it('renders nothing for a role the API refuses', async () => {
    ws.role = 'mentor';
    api.getLegalEntity.mockRejectedValue(new ApiError(403, 'x', { error: { code: 'FORBIDDEN', message: "You don't have permission to do that.", field_errors: [] } }));
    const { container } = render(<EntityCard />);
    await waitFor(() => expect(container).toBeEmptyDOMElement());
  });
});
