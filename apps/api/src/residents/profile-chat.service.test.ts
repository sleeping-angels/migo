import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { BarangayService } from '../geo/barangay.service.js';
import type { GeocodingService } from '../geo/geocoding.service.js';
import {
  formatProfile,
  isActiveProfile,
  PROFILE_DONE_CHOICE,
  PROFILE_FIELDS,
  PROFILE_INTRO,
  PROFILE_LABELS,
  PROFILE_SAVED_REPLY,
  PROFILE_SKIP_CHOICE,
  NO_BARANGAY_REPLY,
  ProfileChatService,
  type ProfileField,
  type ProfileState,
} from './profile-chat.service.js';
import type { ResidentDetails, ResidentsService } from './residents.service.js';

vi.mock('../config/env.js', () => ({ env: {} }));

const empty: ResidentDetails = {
  name: null,
  contactNumber: null,
  age: null,
  sex: null,
  locationText: null,
  barangayId: null,
  location: null,
};

describe('ProfileChatService', () => {
  let saved: ResidentDetails;
  const residents = {
    details: vi.fn(() => Promise.resolve(saved)),
    saveDetails: vi.fn((_id: string, values: Partial<ResidentDetails>) => {
      saved = { ...saved, ...values };
      return Promise.resolve();
    }),
  };
  const barangays = {
    findByName: vi.fn(),
    findIn: vi.fn(),
    mentionedIn: vi.fn(),
    list: vi.fn(() => Promise.resolve([{ id: 'brgy-tacas', name: 'Tacas' }])),
  };
  const geocoding = { geocode: vi.fn() };
  const service = new ProfileChatService(
    residents as unknown as ResidentsService,
    barangays as unknown as BarangayService,
    geocoding as unknown as GeocodingService,
  );
  const askedAt = new Date().toISOString();
  const asking = (field: ProfileField, setup = true): ProfileState => ({
    step: 'field',
    field,
    setup,
    askedAt,
  });
  const card: ProfileState = { step: 'card', askedAt };

  beforeEach(() => {
    saved = { ...empty };
  });
  afterEach(() => vi.clearAllMocks());

  /** No barangay name or geocoder match unless a test sets one. */
  beforeEach(() => {
    barangays.findByName.mockResolvedValue(null);
    barangays.findIn.mockResolvedValue(null);
    geocoding.geocode.mockResolvedValue(null);
  });

  it('asks for the contact number first on a new profile', async () => {
    const reply = await service.start('r1');
    expect(reply.text).toBe(
      `${PROFILE_INTRO} What number can responders call you on?`,
    );
    expect(reply.choices).toEqual([PROFILE_SKIP_CHOICE, PROFILE_DONE_CHOICE]);
    expect(reply.state).toMatchObject({
      step: 'field',
      field: 'contactNumber',
      setup: true,
    });
  });

  it('sets up a profile whose name and number came from elsewhere', async () => {
    saved = { ...empty, name: 'Juan', contactNumber: '09171234567' };
    const reply = await service.start('r1');
    expect(reply.text).toBe(`${PROFILE_INTRO} How old are you?`);
    expect(reply.state).toMatchObject({ field: 'age', setup: true });
  });

  it('shows the card when the resident set up their profile before', async () => {
    saved = { ...empty, contactNumber: '09171234567', age: 40 };
    const reply = await service.start('r1');
    expect(reply.text).toContain(formatProfile(saved, null));
    expect(reply.choices).toEqual([
      ...PROFILE_FIELDS.map((f) => PROFILE_LABELS[f]),
      PROFILE_DONE_CHOICE,
    ]);
    expect(reply.state).toMatchObject({ step: 'card' });
  });

  it('saves an answer and asks the next unset detail', async () => {
    saved = { ...empty, age: 40 };
    const reply = await service.answer('r1', asking('name'), 'Juan Dela Cruz');
    expect(residents.saveDetails).toHaveBeenCalledWith('r1', {
      name: 'Juan Dela Cruz',
    });
    // Age is already saved, so sex comes next.
    expect(reply?.state).toMatchObject({ field: 'sex' });
    expect(reply?.choices).toEqual([
      'Male',
      'Female',
      PROFILE_SKIP_CHOICE,
      PROFILE_DONE_CHOICE,
    ]);
  });

  it('moves on without saving when skipped', async () => {
    const reply = await service.answer('r1', asking('contactNumber'), 'skip');
    expect(residents.saveDetails).not.toHaveBeenCalled();
    expect(reply?.state).toMatchObject({ field: 'name' });
  });

  it('resolves the barangay and point an address names, then shows the card', async () => {
    const point = { lng: 122.23, lat: 10.64 };
    barangays.findIn.mockResolvedValue({ id: 'brgy-tacas' });
    geocoding.geocode.mockResolvedValue({
      point,
      barangay: { id: 'brgy-tacas' },
    });

    const reply = await service.answer(
      'r1',
      asking('address'),
      'Purok 3, Tacas',
    );

    expect(residents.saveDetails).toHaveBeenCalledWith('r1', {
      locationText: 'Purok 3, Tacas',
      barangayId: 'brgy-tacas',
      location: point,
    });
    expect(reply?.state).toMatchObject({ step: 'card' });
    expect(reply?.text).toContain('Barangay: Tacas');
  });

  it('places a landmark-only address through the geocoder', async () => {
    const point = { lng: 122.23, lat: 10.64 };
    geocoding.geocode.mockResolvedValue({
      point,
      barangay: { id: 'brgy-tacas' },
    });

    await service.answer('r1', asking('address'), 'Miagao Church');

    expect(saved).toMatchObject({ barangayId: 'brgy-tacas', location: point });
  });

  it('asks for the barangay when the address resolves to none', async () => {
    saved = { ...empty, barangayId: 'brgy-old' };

    const reply = await service.answer(
      'r1',
      asking('address', false),
      'near the plaza',
    );

    expect(saved.barangayId).toBeNull();
    expect(reply?.text).toBe(
      `${NO_BARANGAY_REPLY} Which barangay do you live in?`,
    );
    expect(reply?.state).toMatchObject({ field: 'barangay', setup: false });
  });

  it('sets the barangay by name and drops the old point', async () => {
    saved = { ...empty, location: { lng: 1, lat: 1 } };
    barangays.findByName.mockResolvedValue({ id: 'brgy-tacas' });

    const reply = await service.answer(
      'r1',
      asking('barangay', false),
      'tacas',
    );

    expect(saved).toMatchObject({ barangayId: 'brgy-tacas', location: null });
    expect(reply?.state).toMatchObject({ step: 'card' });
  });

  it.each([
    ['contactNumber', '12345'],
    ['name', '12345'],
    ['age', 'old'],
    ['age', '150'],
    ['sex', 'maybe'],
    ['barangay', 'somewhere'],
  ] as const)('asks %s again for "%s"', async (field, text) => {
    const reply = await service.answer('r1', asking(field), text);
    expect(residents.saveDetails).not.toHaveBeenCalled();
    expect(reply?.state).toMatchObject({ field });
  });

  it.each([
    ['age', '34 years old', { age: 34 }],
    ['sex', 'babae', { sex: 'female' }],
    ['contactNumber', '+63 917 123 4567', { contactNumber: '09171234567' }],
  ] as const)('reads %s from "%s"', async (field, text, values) => {
    await service.answer('r1', asking(field), text);
    expect(residents.saveDetails).toHaveBeenCalledWith('r1', values);
  });

  it('asks a detail tapped on the card, then shows the card again', async () => {
    saved = { ...empty, name: 'Juan', age: 40 };
    const picked = await service.answer('r1', card, 'age');
    expect(picked?.state).toMatchObject({ field: 'age', setup: false });

    const reply = await service.answer('r1', picked!.state!, '41');
    expect(saved.age).toBe(41);
    expect(reply?.state).toMatchObject({ step: 'card' });
  });

  it('finishes on Done', async () => {
    await expect(service.answer('r1', card, 'done')).resolves.toEqual({
      text: PROFILE_SAVED_REPLY,
      state: null,
    });
  });

  it('finishes on Done mid-setup without saving it', async () => {
    await expect(
      service.answer('r1', asking('name'), 'Done po'),
    ).resolves.toEqual({ text: PROFILE_SAVED_REPLY, state: null });
    expect(residents.saveDetails).not.toHaveBeenCalled();
  });

  it.each(['hi', 'OK!', 'salamat'])(
    'asks again instead of saving "%s" as the name',
    async (text) => {
      const reply = await service.answer('r1', asking('name'), text);
      expect(residents.saveDetails).not.toHaveBeenCalled();
      expect(reply?.state).toMatchObject({ field: 'name' });
    },
  );

  it.each([
    ['0917 123 4567', { contactNumber: '09171234567' }],
    ['34', { age: 34 }],
    ['babae', { sex: 'female' }],
  ] as const)('saves "%s" typed at the card', async (text, values) => {
    const reply = await service.answer('r1', card, text);
    expect(residents.saveDetails).toHaveBeenCalledWith('r1', values);
    expect(reply?.state).toMatchObject({ step: 'card' });
  });

  it('leaves other text at the card to chat', async () => {
    await expect(
      service.answer('r1', card, 'may sunog sa Tacas'),
    ).resolves.toBeNull();
  });
});

describe('isActiveProfile', () => {
  const now = new Date('2026-12-07T10:00:00.000Z');

  it.each([
    ['2026-12-07T09:45:00.000Z', true],
    ['2026-12-07T09:00:00.000Z', false],
  ])('a state asked at %s is active: %s', (askedAt, active) => {
    expect(isActiveProfile({ step: 'card', askedAt }, now)).toBe(active);
  });
});
