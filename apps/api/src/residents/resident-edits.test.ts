import type { ResidentUpdate } from '@repo/shared';
import { describe, expect, it } from 'vitest';
import { changedFields, locationChanged } from './resident-edits.js';

const base: ResidentUpdate = {
  name: 'John Doe',
  contactNumber: '09099923581',
  age: 34,
  sex: 'male',
  locationText: null,
  barangayId: null,
  location: null,
  languagePreference: 'tgl',
  broadcastsOptIn: true,
};

describe('changedFields', () => {
  it('is empty when nothing changed', () => {
    expect(changedFields(base, { ...base })).toEqual([]);
  });

  it('lists each changed field, including ones cleared to null', () => {
    expect(
      changedFields(base, {
        ...base,
        name: null,
        age: 35,
        broadcastsOptIn: false,
      }),
    ).toEqual(['name', 'age', 'broadcastsOptIn']);
  });

  it('leaves out the pinned point, which only follows the address', () => {
    expect(
      changedFields(base, { ...base, location: { lng: 122.2, lat: 10.6 } }),
    ).toEqual([]);
  });
});

describe('locationChanged', () => {
  const point = { lng: 122.2, lat: 10.6 };

  it('is false for the same point or two nulls', () => {
    expect(locationChanged(point, { ...point })).toBe(false);
    expect(locationChanged(null, null)).toBe(false);
  });

  it('is true when the point moves, is set or is cleared', () => {
    expect(locationChanged(point, { ...point, lat: 10.7 })).toBe(true);
    expect(locationChanged(null, point)).toBe(true);
    expect(locationChanged(point, null)).toBe(true);
  });
});
