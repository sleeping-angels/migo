import { describe, expect, it } from 'vitest';
import {
  contactNumberSchema,
  findContactNumber,
  matchChoice,
  isDontKnow,
  parseAnyoneHurt,
  parseIsProxy,
  parseSex,
} from './intake.js';

describe('matchChoice', () => {
  const types = [
    { code: 'fire', name: 'Fire' },
    { code: 'flood', name: 'Flood' },
  ];
  const namesOf = ({ code, name }: (typeof types)[number]) => [code, name];

  it('matches any name, ignoring case and spaces', () => {
    expect(matchChoice(' FLOOD ', types, namesOf)).toBe(types[1]);
  });

  it('returns null without a match', () => {
    expect(matchChoice('quake', types, namesOf)).toBeNull();
  });

  it('ignores punctuation, emoji and "po"', () => {
    expect(matchChoice('Flood po! 🙏', types, namesOf)).toBe(types[1]);
    expect(matchChoice('🙏', types, namesOf)).toBeNull();
  });
});

describe('contactNumberSchema', () => {
  it.each(['09171234567', '0917 123 4567', '+63 917-123-4567', '639171234567'])(
    'normalizes %s',
    (input) => {
      expect(contactNumberSchema.parse(input)).toBe('09171234567');
    },
  );

  it.each(['12345', '0817123456', 'call me'])('rejects %s', (input) => {
    expect(contactNumberSchema.safeParse(input).success).toBe(false);
  });
});

describe('parseAnyoneHurt', () => {
  it.each([
    ['Yes', 'yes'],
    ['huo', 'yes'],
    ['No.', 'no'],
    ['wala', 'no'],
    ["Don't know", 'unknown'],
    ['ambot', 'unknown'],
  ] as const)('reads %s as %s', (input, expected) => {
    expect(parseAnyoneHurt(input)).toBe(expected);
  });

  it('rejects anything else', () => {
    expect(parseAnyoneHurt('maybe two')).toBeNull();
  });
});

describe('isDontKnow', () => {
  it.each(["Don't know", 'dont know', 'Ambot.'])('accepts %s', (input) => {
    expect(isDontKnow(input)).toBe(true);
  });

  it('rejects other answers', () => {
    expect(isDontKnow('no')).toBe(false);
  });
});

describe('parseSex', () => {
  it.each([
    ['Female', 'female'],
    ['babayi', 'female'],
    ['M', 'male'],
    ['lalaki', 'male'],
  ] as const)('reads %s as %s', (input, expected) => {
    expect(parseSex(input)).toBe(expected);
  });

  it('rejects anything else', () => {
    expect(parseSex('two of them')).toBeNull();
  });
});

describe('parseIsProxy', () => {
  it('reads labels and known words', () => {
    expect(parseIsProxy('It happened to me')).toBe(false);
    expect(parseIsProxy('ako.')).toBe(false);
    expect(parseIsProxy('For someone else')).toBe(true);
    expect(parseIsProxy('Saksi')).toBe(true);
  });

  it('returns null for anything else', () => {
    expect(parseIsProxy('maybe')).toBeNull();
    expect(parseIsProxy('yes')).toBeNull();
    expect(parseIsProxy('no')).toBeNull();
  });
});

describe('findContactNumber', () => {
  it.each([
    ['09171234567', '09171234567'],
    ['0917 123 4567 po', '09171234567'],
    ['ito po number ko +63 917-123-4567', '09171234567'],
    ['9171234567', '09171234567'],
  ])('finds the number in "%s"', (text, number) => {
    expect(findContactNumber(text)).toBe(number);
  });

  it.each(['wala', '12345', '091712345678'])('finds none in "%s"', (text) => {
    expect(findContactNumber(text)).toBeNull();
  });
});
