import { type ResidentUpdate, residentUpdateSchema } from '@repo/shared';

/** The editable fields whose value differs between `current` and `values`. */
export function changedFields(current: ResidentUpdate, values: ResidentUpdate) {
  return residentUpdateSchema
    .keyof()
    .options.filter((field) => current[field] !== values[field]);
}
