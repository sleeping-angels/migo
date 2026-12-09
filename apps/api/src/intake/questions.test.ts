import { describe, expect, it } from 'vitest';
import { isHome } from './questions.js';

describe('isHome', () => {
  it.each([
    'sa bahay ko',
    'bahay namin',
    'Di sa balay.',
    'diri sa balay namon',
    'sa amon',
    'dito sa bahay',
    'my house',
    'at home',
    'Home',
  ])('reads %j as home', (text) => {
    expect(isHome(text)).toBe(true);
  });

  it.each([
    'sa balay ni Nena',
    'bahay ng kapitbahay',
    "my neighbor's house",
    'Tacas',
    'sa may simbahan',
  ])('reads %j as another place', (text) => {
    expect(isHome(text)).toBe(false);
  });
});
