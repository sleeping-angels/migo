/** A report this young gets the new dot. */
const NEW_FOR_MS = 5 * 60 * 1000;

/** True while a report created at `createdAt` still counts as new at `now`. */
export function isNewReport(createdAt: Date, now: Date) {
  return now.getTime() - createdAt.getTime() < NEW_FOR_MS;
}
