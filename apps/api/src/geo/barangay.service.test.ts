import { describe, expect, it, vi } from 'vitest';
import { BarangayService, barangayKey } from './barangay.service.js';
import type { GeoRepository } from './geo.repository.js';

vi.mock('../config/env.js', () => ({ env: {} }));

describe('barangayKey', () => {
  it.each([
    ['Tacas (Pob.)', 'Tacas'],
    ['Brgy. Tacas', 'Tacas'],
    ['barangay tacas', 'Tacas'],
    ['Poblacion Tacas', 'Tacas'],
    ['oya oy', 'Oya-oy'],
    ['MAT-Y', 'Mat-y'],
    ['Narat-án', 'Narat-an'],
    ['  Kirayan   Norte ', 'Kirayan Norte'],
  ])('matches %j to %j', (input, name) => {
    expect(barangayKey(input)).toBe(barangayKey(name));
  });

  it('keeps distinct barangays apart', () => {
    expect(barangayKey('Kirayan Norte')).not.toBe(barangayKey('Kirayan Sur'));
  });
});

describe('BarangayService.findIn', () => {
  const names = [
    'Tacas',
    'Taal',
    'Mat-y',
    'Oya-oy',
    'Baybay Norte',
    'Baybay Sur',
    'Kirayan Norte',
    'Sapa',
    'Banga',
  ];
  const service = new BarangayService({
    findBarangays: () =>
      Promise.resolve(names.map((name) => ({ id: name, name }))),
  } as unknown as GeoRepository);

  it.each([
    ['may sunog sa Tacas', 'Tacas'],
    ['malapit sa chapel, Brgy. Tacas', 'Tacas'],
    ['sa Tacass', 'Tacas'],
    ['sa Tcaas', 'Tacas'],
    ['national highway sa Mat-y', 'Mat-y'],
    ['sa oya oy', 'Oya-oy'],
    ['Baybay Norte kaganina', 'Baybay Norte'],
    ['Baybay Nrte', 'Baybay Norte'],
  ])('finds %j in %j', async (text, name) => {
    await expect(service.findIn(text)).resolves.toMatchObject({ name });
  });

  it.each([
    ['malapit sa chapel', 'no barangay'],
    ['sa Baybay', 'a name two barangays share'],
    ['sa Tacas kag Mat-y', 'two barangays'],
    ['sa Mat-x', 'a typo in a short name'],
    ['sa Taas', 'a word one typo from a short name'],
    ['sa sapa malapit sa eskwelahan', 'a common word that is a name'],
    ['sa banwa', 'a common word one typo from a name'],
  ])('returns null for %j: %s', async (text) => {
    await expect(service.findIn(text)).resolves.toBeNull();
  });
});
