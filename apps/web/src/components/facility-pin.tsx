import { cn } from 'cn';
import { FACILITY_KINDS, type FacilityKind } from '@/lib/facility-kinds';

/** A facility kind's letter on a tinted square in its color; square so it never reads as a severity pin. */
export function FacilityBadge({
  kind,
  className,
}: {
  kind: FacilityKind;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        'flex size-5 shrink-0 items-center justify-center rounded-sm border text-[0.65rem] font-semibold',
        FACILITY_KINDS[kind].color,
        className,
      )}
    >
      {FACILITY_KINDS[kind].letter}
    </span>
  );
}

/** A facility as a map pin, named for screen readers; flat, so shadowed incident pins stand out. */
export function FacilityPin({
  kind,
  name,
}: {
  kind: FacilityKind;
  name: string;
}) {
  return (
    <div role="img" aria-label={`${FACILITY_KINDS[kind].one}: ${name}`}>
      <FacilityBadge kind={kind} className="size-6 border-2 text-xs" />
    </div>
  );
}
