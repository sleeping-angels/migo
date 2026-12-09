export const APP_NAME = 'MIGO';

/** Spatial reference ID for WGS 84, used by every geography column. */
export const SRID = 4326;

/**
 * How long a resident's report stays open after their last message. Messages
 * within it fill in the same report; later ones start a new one.
 */
export const OPEN_REPORT_MINUTES = 30;

/**
 * How long a resident's latest report stays theirs to write about after their
 * last message, whatever its status. Past {@link OPEN_REPORT_MINUTES}, a
 * message within it is added to that report instead of starting a new one,
 * unless it's another incident.
 */
export const REPORT_CONTEXT_HOURS = 12;
