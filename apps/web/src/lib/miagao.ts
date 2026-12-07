type Bounds = [west: number, south: number, east: number, north: number];

/** The extent of Miagao's 119 barangay boundaries, rounded outward. */
export const MIAGAO_BOUNDS: Bounds = [122.0947, 10.609, 122.2796, 10.756];

/* Degrees of slack on every side, about 5.5 km, so a 16:9 map can frame the whole town. */
const VIEW_MARGIN = 0.05;

/** How far a map may pan and zoom out: the extent plus the margin. */
export const MIAGAO_VIEW_BOUNDS: Bounds = [
  MIAGAO_BOUNDS[0] - VIEW_MARGIN,
  MIAGAO_BOUNDS[1] - VIEW_MARGIN,
  MIAGAO_BOUNDS[2] + VIEW_MARGIN,
  MIAGAO_BOUNDS[3] + VIEW_MARGIN,
];

/** [lng, lat] at the middle of the extent. */
export const MIAGAO_CENTER: [number, number] = [
  (MIAGAO_BOUNDS[0] + MIAGAO_BOUNDS[2]) / 2,
  (MIAGAO_BOUNDS[1] + MIAGAO_BOUNDS[3]) / 2,
];
