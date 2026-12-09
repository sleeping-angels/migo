import { FACILITY_KINDS, type FacilityKind } from '@/lib/facility-kinds';

/**
 * Emergency facilities shown on the responders' map. Edit by hand; each entry
 * keeps one source:
 * - `osm:<n|w|r><id>`: an OpenStreetMap node, way or relation, checkable at
 *   openstreetmap.org. © OpenStreetMap contributors, ODbL 1.0. Found through
 *   Nominatim on 2026-11-30 and Overpass (amenity=townhall) on 2026-12-02,
 *   each checked to lie inside a Miagao barangay boundary.
 * - `mdrrmo:<n>`: entry n of MDRRMO Miagao's own list, numbered from 1.
 *
 * The MDRRMO office isn't listed: its pin comes from the office info admins
 * edit (`useFacilities`).
 *
 * Names are tidied; a hall is named after its barangay, including unnamed OSM
 * townhalls. Other unnamed points, private clinics and OSM "shelter" points
 * (often waiting sheds) are left out. OSM has no evacuation center in Miagao
 * yet; add them from MDRRMO's list. Alimodias's hall lies inside Olango's
 * boundary; confirm locally.
 */

/** Kinds shown when the map opens: all of them. */
export const DEFAULT_FACILITY_KINDS = Object.keys(
  FACILITY_KINDS,
) as FacilityKind[];

export type Facility = {
  kind: FacilityKind;
  name: string;
  lng: number;
  lat: number;
  /** The barangay name as in the barangay table, or the office's address. */
  place: string;
  contactNumber?: string;
  /** `osm:<n|w|r><id>`, `mdrrmo:<n>` or `office`; unique, so it doubles as the React key. */
  source: string;
};

export const FACILITIES: Facility[] = [
  {
    kind: 'police',
    name: 'Miagao Municipal Police Office',
    lng: 122.234808,
    lat: 10.640787,
    place: 'Baybay Sur',
    source: 'osm:w298340136',
  },
  {
    kind: 'fire',
    name: 'Miagao Municipal Fire Station',
    lng: 122.234924,
    lat: 10.640859,
    place: 'Baybay Sur',
    source: 'osm:w298340135',
  },
  {
    kind: 'health',
    name: 'Miagao Health Center',
    lng: 122.235105,
    lat: 10.640516,
    place: 'Baybay Sur',
    source: 'osm:w298135417',
  },
  {
    kind: 'barangay-hall',
    name: 'Aguiauan Barangay Hall',
    lng: 122.207406,
    lat: 10.679897,
    place: 'Aguiauan',
    source: 'osm:w661058362',
  },
  {
    kind: 'barangay-hall',
    name: 'Alimodias Barangay Hall',
    lng: 122.148378,
    lat: 10.702099,
    place: 'Alimodias',
    source: 'osm:w642782037',
  },
  {
    kind: 'barangay-hall',
    name: 'Bangladan Barangay Hall',
    lng: 122.261899,
    lat: 10.678466,
    place: 'Bangladan',
    source: 'osm:w810317327',
  },
  {
    kind: 'barangay-hall',
    name: 'Baybay Norte Barangay Hall',
    lng: 122.237705,
    lat: 10.638556,
    place: 'Baybay Norte',
    source: 'osm:w1472538931',
  },
  {
    kind: 'barangay-hall',
    name: 'Bugtong Lumangan Barangay Hall',
    lng: 122.202298,
    lat: 10.664542,
    place: 'Bugtong Lumangan',
    source: 'osm:w661058356',
  },
  {
    kind: 'barangay-hall',
    name: 'Damilisan Barangay Hall',
    lng: 122.197827,
    lat: 10.632387,
    place: 'Damilisan',
    source: 'osm:w1527427530',
  },
  {
    kind: 'barangay-hall',
    name: 'Diday Barangay Hall',
    lng: 122.198471,
    lat: 10.669225,
    place: 'Diday',
    source: 'osm:w661058354',
  },
  {
    kind: 'barangay-hall',
    name: 'Lanutan Barangay Hall',
    lng: 122.18225,
    lat: 10.622041,
    place: 'Lanutan',
    source: 'osm:w299029252',
  },
  {
    kind: 'barangay-hall',
    name: 'Maringyan Barangay Hall',
    lng: 122.178618,
    lat: 10.621686,
    place: 'Maringyan',
    source: 'osm:w299029250',
  },
  {
    kind: 'barangay-hall',
    name: 'Palaca Barangay Hall',
    lng: 122.208421,
    lat: 10.63912,
    place: 'Palaca',
    source: 'osm:w1359781197',
  },
  {
    kind: 'barangay-hall',
    name: 'San Rafael Barangay Hall',
    lng: 122.175106,
    lat: 10.617698,
    place: 'San Rafael',
    source: 'osm:w299029254',
  },
];

/** The facility's OpenStreetMap page, or null when it isn't from OSM. */
export function osmUrl(source: string): string | null {
  const match = /^osm:([nwr])(\d+)$/.exec(source);
  if (!match) return null;
  const type = { n: 'node', w: 'way', r: 'relation' }[
    match[1] as 'n' | 'w' | 'r'
  ];
  return `https://www.openstreetmap.org/${type}/${match[2]}`;
}
