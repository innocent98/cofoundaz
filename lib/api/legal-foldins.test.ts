import { beforeEach, describe, expect, it, vi } from 'vitest';

const client = vi.hoisted(() => ({ apiClient: vi.fn() }));
vi.mock('./client', async (importOriginal) => ({ ...(await importOriginal<object>()), apiClient: client.apiClient }));

import { addComplianceLink, getLegalEntity, listComplianceItems, removeComplianceLink, saveLegalEntity, toLegalError } from './legal';
import { ApiError } from './client';

// Shapes from cofoundaz-api/docs/fe-integration-guide-legal-entity-compliance-owners.md (live captures, API #282).
const options = {
  jurisdictions: [{ code: 'NG', name: 'Nigeria' }, { code: 'US-DE', name: 'Delaware, USA' }],
  entity_types: [{ code: 'private_limited', label: 'Private limited company' }],
};

describe('legal fold-ins api (L3-D)', () => {
  beforeEach(() => client.apiClient.mockReset());

  it('reads the entity card, null until the first save', async () => {
    client.apiClient.mockResolvedValue({ data: { entity: null, options }, meta: null });
    const state = await getLegalEntity();
    expect(client.apiClient).toHaveBeenCalledWith('/legal/entity');
    expect(state.entity).toBeNull();
    expect(state.options.jurisdictions).toHaveLength(2);
  });

  it('PUTs every field, empty optional ones as null, so nothing saved is cleared by accident', async () => {
    client.apiClient.mockResolvedValue({ data: { entity: null, options }, meta: null });
    await saveLegalEntity({ jurisdiction: 'US-DE', entity_type: 'c_corp', name: 'Placeholder Inc', reg_no: null, formed_on: null });
    const [path, init] = client.apiClient.mock.calls[0];
    expect(path).toBe('/legal/entity');
    expect(init.method).toBe('PUT');
    expect(JSON.parse(init.body)).toEqual({ jurisdiction: 'US-DE', entity_type: 'c_corp', name: 'Placeholder Inc', reg_no: null, formed_on: null });
  });

  it('filters filings by owner on the server', async () => {
    client.apiClient.mockResolvedValue({ data: { compliance_items: [] }, meta: null });
    await listComplianceItems({ owner_id: 'u-1' });
    expect(client.apiClient).toHaveBeenCalledWith('/legal/compliance-items?owner_id=u-1');
  });

  it('links one document or file and removes a link by its own id', async () => {
    client.apiClient.mockResolvedValue({ data: { id: 'i-1', links: [] }, meta: null });
    await addComplianceLink('i-1', { document_id: 'd-1' });
    expect(client.apiClient.mock.calls[0][0]).toBe('/legal/compliance-items/i-1/links');
    expect(JSON.parse(client.apiClient.mock.calls[0][1].body)).toEqual({ document_id: 'd-1' });
    await removeComplianceLink('i-1', 'l-1');
    expect(client.apiClient.mock.calls[1]).toEqual(['/legal/compliance-items/i-1/links/l-1', { method: 'DELETE' }]);
  });

  it('keeps the form-level link error under the empty field key', () => {
    const le = toLegalError(
      new ApiError(422, 'Unprocessable', {
        error: {
          code: 'VALIDATION_ERROR',
          message: 'Please check the highlighted fields.',
          field_errors: [{ field: '', message: 'Value error, send exactly one of document_id or file_id' }],
        },
      }),
    );
    expect(le.fieldErrors['']).toBe('Value error, send exactly one of document_id or file_id');
  });
});
