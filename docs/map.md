# Map

Incident map pins and, later, the heatmap (EP7).

- API: `apps/api/src/map/` (empty; pins read the triage feed)
- Web: `apps/web/src/features/map/`

## Dashboard

- `/dashboard/map`: pins filtered by type, severity, status and date. Loaded lazily (NFR9). Every status is on by default, so it fetches every report with `reportQueries.feed()`; narrowed to open statuses only, it fetches open reports only (`reportQueries.list({ status: ['open'] })`), unless a linked report isn't open. `?lng=&lat=&place=` pins a place, such as a resident's home from their profile. It opens tilted 30° and `MapControls`' 3D button (`show3d`) switches between flat and that tilt.
- `/dashboard` (home): `OpenReportsMinimap` pins open reports (`reportQueries.list({ status: ['open'] })`) and links to the full map. It frames every pin, keeps scroll zoom off so the page scrolls past it, and shows the map credits under the map so they never cover pins.

Both maps draw pins with `ReportPins` and the colors with `SeverityLegend`.

## Place search

`/dashboard/map`'s search box (#173) sits first in the top row, full width on phones so the filters wrap below it. It resolves a query in two tiers:

- **Barangays** match as you type, from the cached `geoQueries.barangays()` list, by `barangayKey` (case, accents, punctuation, "Brgy.", "(Pob.)"): names starting with the query first, then names containing it, up to 5. Enter on an exact barangay name picks it without a request.
- **Streets and landmarks** are searched only on Enter, through `GET /geo/places`; Nominatim's [usage policy](https://operations.osmfoundation.org/policies/nominatim/) forbids autocomplete. One result is picked at once; several open a list.

A picked barangay gets a dashed outline and the map frames its boundary (`FitBounds`); a place gets a teardrop pin, larger than incident pins, at `z-10` and the map flies to it at zoom 16 ([brand.md](specs/brand.md#search-result) explains the look). The box shows "No place in Miagao matches." for an empty answer and "Place search is unavailable…" for a 503. Clearing the box removes the result and leaves the map where it is. The search isn't kept in the URL.

## Bounds

Every map in the app is the shared `Map` in `apps/web/src/components/map.tsx`, which keeps the view on Miagao. `apps/web/src/lib/miagao.ts` holds the numbers:

- `MIAGAO_BOUNDS`: the extent of the 119 barangay boundaries.
- `MIAGAO_VIEW_BOUNDS`: that extent plus 0.05° (about 5.5 km) on every side, passed as `maxBounds`. Panning stops there, and so does zooming out once the box fills the map.
- `MIAGAO_CENTER`: the middle of the extent, where maps open.

The margin is that wide so a 16:9 map can frame the whole town. A map more than about twice as wide as it is tall can't, whatever the margin; it shows a band of the town and pans for the rest. A map can pass its own `maxBounds` to opt out; the barangay map does, since it is often far wider than that and frames whichever barangays are outlined, which can span the town.

The box is a rectangle, so its corners are sea and neighbouring towns. It keeps the view near Miagao; it doesn't stop a pin from landing outside it ([#239](https://github.com/sleeping-angels/migo/issues/239)).

MapLibre loads only when a map mounts: nothing imports `maplibre-gl` statically (take classes such as `LngLatBounds` from `useMap().mapLib`), and its worker URL is set when the library loads. The service worker doesn't precache it; it's cached on first use.

When a map can't start, most often because the browser has no WebGL2, the shared `Map` shows "Map unavailable on this device." in its place and the rest of the page keeps working. On `/report` the barangay select and the place field still take the location.

## Facilities

`/dashboard/map` also pins emergency facilities (#187): MDRRMO, barangay halls, police, fire, health offices and evacuation centers. Each is a square with its kind's letter (`M B P F H E`), outlined and lettered in the kind's `--facility-*` color on a tint of it ([brand.md](specs/brand.md#facility-colors) explains the colors). Only incident pins are solid, so the two never read alike. Facility markers sit at `z-0` and incident markers at `z-1` (focused and the search pin `z-10`, popups `z-20`), so incidents stay on top whenever a kind is toggled on. The "Show on map" legend has a checkbox per kind that has facilities, with its count; every kind starts shown. A facility's popup shows its name, kind, barangay (the address for MDRRMO), contact number when known, and its OpenStreetMap link.

The list is `FACILITIES` in `apps/web/src/features/map/lib/facilities.ts`, edited by hand. The MDRRMO office isn't in it: `useFacilities` adds it from the office info admins edit (`GET /info/office`, [info.md](info.md)), falling back to the seeded location while that loads. Each entry keeps one source: an OpenStreetMap element (`osm:w123`, ODbL) or entry n of MDRRMO's list (`mdrrmo:1`). To add one, append an entry with its `place` spelled as in the barangay table; `facilities.test.ts` checks it lies inside Miagao and its source is unique. The home minimap shows reports only.

### Not mapped yet

The list is partial, so a missing pin doesn't mean there's no facility nearby. MDRRMO's office comes from its office info; the rest is from OpenStreetMap, which lacks:

- **Evacuation centers:** none mapped.
- **Barangay health stations:** none added; only the Miagao Health Center (RHU) is mapped.
- **Barangay halls:** 108 of 119 missing: Agdum, Awang, Bacauan, Bacolod, Bagumbayan, Banbanan, Banga, Banuyao, Baraclayan, Bariri, Baybay Sur, Belen, Bolho, Bolocaue, Buenavista Norte, Buenavista Sur, Bugtong Naulid, Cabalaunan, Cabangcalan, Cabunotan, Cadoldolan, Cagbang, Caitib, Calagtangan, Calampitao, Cavite, Cawayanan, Cubay, Cubay Ubos, Dalije, Dawog, Dingle, Durog, Frantilla, Fundacion, Gines, Guibongan, Igbita, Igbugo, Igcabidio, Igcabito-on, Igcatambor, Igdalaquit, Igdulaca, Igpajo, Igpandan, Igpuro, Igpuro-Bariri, Igsoligue, Igtuba, Ilog-ilog, Indag-an, Kirayan Norte, Kirayan Sur, Kirayan Tacas, Lacadon, La Consolacion, Lumangan, Mabayan, Maduyo, Malagyan, Mambatad, Maninila, Maricolcol, Matalngon, Mat-y, Naclub, Nam-o Norte, Nam-o Sur, Narat-an, Narorogan, Naulid, Olango, Ongyod, Onop, Oya-oy, Oyungan, Paro-on, Potrido, Pudpud, Pungtod Monteclaro, Pungtod Naulid, Sag-on, San Fernando, San Jose, Sapa, Saring, Sibucao, Taal, Tabunacan, Tacas, Tambong, Tan-agan, Tatoy, Ticdalan, Tig-amaga, Tig-Apog-Apog, Tigbagacay, Tiglawa, Tigmalapad, Tigmarabo, To-og, Tugura-ao, Tumagboc, Ubos Ilawod, Ubos Ilaya, Valencia, Wayang.

Add each from MDRRMO's list as `mdrrmo:<n>` and remove it from this list.

Map depends on triage, never the reverse. Spatial queries (heatmap aggregation, GeoJSON pins) belong here, not in triage.
