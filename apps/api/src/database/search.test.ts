import { describe, expect, it } from 'vitest';
import { containsPattern } from './search.js';

describe('containsPattern', () => {
  it.each([
    ['wind', '%wind%'],
    ['50%', '%50\\%%'],
    ['storm_surge', '%storm\\_surge%'],
    ['a\\b', '%a\\\\b%'],
  ])('reads %j as %j', (search, expected) => {
    expect(containsPattern(search)).toBe(expected);
  });
});
