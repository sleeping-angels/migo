import type { ResidentUpdate } from '@repo/shared';
import { describe, expect, it } from 'vitest';
import { changedFields } from './resident-edits.js';

const base: ResidentUpdate = {
  name: 'John Doe',
  contactNumber: '09099923581',
  age: 34,
  sex: 'male',
  locationText: null,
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
});
