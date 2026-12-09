import { cn } from 'cn';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { FacilityBadge } from '@/components/facility-pin';
import { FACILITY_KINDS, type FacilityKind } from '@/lib/facility-kinds';
import { type Facility } from '../lib/facilities';
import { useFacilities } from '../hooks/use-facilities';

/* Kinds with at least one facility, in legend order, with their counts. */
function kindsWithCounts(facilities: Facility[]) {
  return (Object.keys(FACILITY_KINDS) as FacilityKind[])
    .map((kind) => ({
      kind,
      count: facilities.filter((facility) => facility.kind === kind).length,
    }))
    .filter(({ count }) => count > 0);
}

/** "Show on map": a checkbox per facility kind, styled like `SeverityLegend`. */
export function FacilityLegend({
  value,
  onChange,
  className,
}: {
  value: FacilityKind[];
  onChange: (value: FacilityKind[]) => void;
  className?: string;
}) {
  const kinds = kindsWithCounts(useFacilities());
  if (!kinds.length) return null;

  /* Adds or removes one kind. */
  const toggle = (kind: FacilityKind, shown: boolean) =>
    onChange(shown ? [...value, kind] : value.filter((k) => k !== kind));

  return (
    <div
      className={cn(
        'flex flex-col gap-1.5 rounded-lg border bg-background px-3 py-2.5 text-xs shadow-sm',
        className,
      )}
    >
      <span className="font-medium text-muted-foreground">Show on map</span>
      {kinds.map(({ kind, count }) => (
        <div key={kind} className="flex items-center gap-2">
          <Checkbox
            id={`facility-${kind}`}
            checked={value.includes(kind)}
            onCheckedChange={(checked) => toggle(kind, checked)}
          />
          <FacilityBadge kind={kind} />
          <Label htmlFor={`facility-${kind}`} className="text-xs font-normal">
            {FACILITY_KINDS[kind].label} ({count})
          </Label>
        </div>
      ))}
    </div>
  );
}
