import { describe, expect, it } from 'vitest';
import { MIAGAO_BOUNDS } from '@/lib/miagao';
import { FACILITIES } from './facilities';

const [west, south, east, north] = MIAGAO_BOUNDS;

describe('FACILITIES', () => {
  /* Catches swapped lat/lng and points copied from a neighboring town. */
  it.each(FACILITIES)('places $name inside Miagao', ({ lng, lat }) => {
    expect(lng).toBeGreaterThan(west);
    expect(lng).toBeLessThan(east);
    expect(lat).toBeGreaterThan(south);
    expect(lat).toBeLessThan(north);
  });

  /* Every point is traceable, and a source isn't used twice. */
  it('gives each facility its own valid source', () => {
    const sources = FACILITIES.map((facility) => facility.source);
    for (const source of sources) {
      expect(source).toMatch(/^(osm:[nwr]\d+|mdrrmo:\d+)$/);
    }
    expect(new Set(sources).size).toBe(sources.length);
  });
});
