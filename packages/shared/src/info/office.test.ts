import { describe, expect, it } from 'vitest';
import {
  defaultOfficeInfo,
  formatOfficeHours,
  formatPhPhone,
  officeInfoUpdateSchema,
} from './office.js';

describe('formatPhPhone', () => {
  it.each([
    ['09662430331', '0966 243 0331'],
    ['+63 966 243 0331', '0966 243 0331'],
    ['639662430331', '0966 243 0331'],
    ['0966-243-0331', '0966 243 0331'],
    ['(033) 337-6249', '(033) 337-6249'],
    ['033 337 6249', '(033) 337-6249'],
    ['+63 33 337 6249', '(033) 337-6249'],
    ['(02) 8123 4567', '(02) 8123-4567'],
  ])('formats %s as %s', (input, expected) => {
    expect(formatPhPhone(input)).toBe(expected);
  });

  it.each([
    ['337-6249', 'a landline without its area code'],
    ['911', 'a short code'],
    ['0966243033', 'a mobile number a digit short'],
    ['MDRRMO hotline', 'text'],
    ['+1 415 555 0100', 'a foreign number'],
  ])('rejects %s (%s)', (input) => {
    expect(formatPhPhone(input)).toBeNull();
  });
});

describe('formatOfficeHours', () => {
  const weekday = (day: 'mon' | 'tue' | 'wed' | 'thu' | 'fri' | 'sat') => ({
    day,
    opens: '08:00',
    closes: '17:00',
  });

  it('groups consecutive days that share hours', () => {
    expect(
      formatOfficeHours({
        alwaysOpen: true,
        schedule: (['fri', 'mon', 'tue', 'wed', 'thu'] as const).map(weekday),
        note: 'Closed on holidays.',
      }),
    ).toEqual([
      'Open 24/7 for emergencies',
      'Office hours: Mon–Fri, 8:00 AM–5:00 PM',
      'Closed on holidays.',
    ]);
  });

  it('splits days with different hours or a gap', () => {
    expect(
      formatOfficeHours({
        alwaysOpen: false,
        schedule: [
          weekday('mon'),
          weekday('wed'),
          { day: 'sat', opens: '00:00', closes: '12:30' },
        ],
        note: null,
      }),
    ).toEqual([
      'Mon, 8:00 AM–5:00 PM; Wed, 8:00 AM–5:00 PM; Sat, 12:00 AM–12:30 PM',
    ]);
  });
});

describe('officeInfoUpdateSchema', () => {
  const valid = {
    ...defaultOfficeInfo,
    phones: ['09662430331'],
    facebook: ' ',
    staff: [{ role: 'MDRRM Officer', name: '' }],
  };

  it('formats numbers and reads blanks as null', () => {
    const parsed = officeInfoUpdateSchema.parse(valid);

    expect(parsed.phones).toEqual(['0966 243 0331']);
    expect(parsed.facebook).toBeNull();
    expect(parsed.staff).toEqual([{ role: 'MDRRM Officer', name: null }]);
  });

  it.each([
    ['https://www.facebook.com/MDRRMOMiagao', true],
    ['https://m.me/MDRRMOMiagao', true],
    ['https://www.facebook.com/', false],
    ['https://example.com/MDRRMOMiagao', false],
    ['MIGO Miagao page', false],
  ])('accepts %s as the Facebook page: %s', (facebook, ok) => {
    expect(
      officeInfoUpdateSchema.safeParse({ ...valid, facebook }).success,
    ).toBe(ok);
  });

  it('rejects hours that close before they open', () => {
    const hours = {
      alwaysOpen: false,
      schedule: [{ day: 'mon', opens: '17:00', closes: '08:00' }],
      note: null,
    };

    expect(officeInfoUpdateSchema.safeParse({ ...valid, hours }).success).toBe(
      false,
    );
  });

  it('rejects hours with neither 24/7 nor any day', () => {
    const hours = { alwaysOpen: false, schedule: [], note: 'Call ahead' };

    expect(officeInfoUpdateSchema.safeParse({ ...valid, hours }).success).toBe(
      false,
    );
  });
});
