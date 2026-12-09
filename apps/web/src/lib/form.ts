/**
 * Whether a field shows its error: only after it's left or the form was
 * submitted, so typing never flags a value that isn't finished yet. After
 * that, the error follows each change, so it clears once the value is valid.
 */
export function showsError(
  meta: { isBlurred: boolean; isValid: boolean },
  submissionAttempts: number,
) {
  return (meta.isBlurred || submissionAttempts > 0) && !meta.isValid;
}
