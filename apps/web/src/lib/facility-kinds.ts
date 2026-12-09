/**
 * Facility kinds in legend order, with their marker's letter and color. Colors
 * are the `--facility-*` theme tokens (index.css, brand.md), drawn as outline
 * and letter on a tint, so only incident pins are solid color.
 */
export const FACILITY_KINDS = {
  mdrrmo: {
    label: 'MDRRMO',
    one: 'MDRRMO office',
    letter: 'M',
    color:
      'border-facility-mdrrmo bg-facility-mdrrmo-tint text-facility-mdrrmo-foreground',
  },
  'barangay-hall': {
    label: 'Barangay halls',
    one: 'Barangay hall',
    letter: 'B',
    color:
      'border-facility-hall bg-facility-hall-tint text-facility-hall-foreground',
  },
  police: {
    label: 'Police stations',
    one: 'Police station',
    letter: 'P',
    color:
      'border-facility-police bg-facility-police-tint text-facility-police-foreground',
  },
  fire: {
    label: 'Fire stations',
    one: 'Fire station',
    letter: 'F',
    color:
      'border-facility-fire bg-facility-fire-tint text-facility-fire-foreground',
  },
  health: {
    label: 'Health offices',
    one: 'Health office',
    letter: 'H',
    color:
      'border-facility-health bg-facility-health-tint text-facility-health-foreground',
  },
  evacuation: {
    label: 'Evacuation centers',
    one: 'Evacuation center',
    letter: 'E',
    color:
      'border-facility-evacuation bg-facility-evacuation-tint text-facility-evacuation-foreground',
  },
} as const;

export type FacilityKind = keyof typeof FACILITY_KINDS;
