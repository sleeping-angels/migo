/**
 * A primary dot, like an unread marker, for a report still new (`isNewReport`).
 * "New" stays readable to screen readers.
 */
export function NewDot() {
  return (
    <span
      title="New report"
      className="inline-block size-2 shrink-0 self-center rounded-full bg-primary"
    >
      <span className="sr-only">New</span>
    </span>
  );
}
