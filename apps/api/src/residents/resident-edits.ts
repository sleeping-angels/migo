import { type ResidentUpdate, residentUpdateSchema } from '@repo/shared';

/** Fields recorded in `ResidentEdit`; the point only follows the address. */
export type LoggedField = Exclude<keyof ResidentUpdate, 'location'>;

/** The recorded fields whose value differs between `current` and `values`. */
export function changedFields(
  current: ResidentUpdate,
  values: ResidentUpdate,
): LoggedField[] {
  return residentUpdateSchema
    .keyof()
    .options.filter(
      (field): field is LoggedField =>
        field !== 'location' && current[field] !== values[field],
    );
}

/** Whether the pinned point moved, was set or was cleared. */
export function locationChanged(
  current: ResidentUpdate['location'],
  next: ResidentUpdate['location'],
) {
  if (!current || !next) return current !== next;
  return current.lng !== next.lng || current.lat !== next.lat;
}
