import { describe, expect, it } from 'vitest';
import { advisoryCreateSchema } from './broadcast.js';

describe('advisoryCreateSchema', () => {
  const content = {
    title: 'Gale warning',
    message: 'Stay clear of the shore.',
  };

  it('defaults empty targeting filters to unrestricted targeting', () => {
    expect(advisoryCreateSchema.parse(content)).toMatchObject({
      targetBarangayIds: [],
      targetHazards: [],
      targetLandTypes: [],
    });
  });

  it('rejects the legacy incident-type field rather than broadening the target', () => {
    expect(
      advisoryCreateSchema.safeParse({
        ...content,
        targetIncidentTypeId: '00000000-0000-4000-8000-000000000003',
      }).success,
    ).toBe(false);
  });
});
