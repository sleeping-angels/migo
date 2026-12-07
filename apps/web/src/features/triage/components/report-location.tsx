import type { ReportDetail } from '@repo/shared';
import { LocationLabel } from '@/components/location-label';
import { Badge } from '@/components/ui/badge';

/** A report's place linked to the map, marked when its pin lies outside Miagao; null with neither. */
export function ReportLocation({
  text,
  report,
}: {
  text: string | null;
  report: Pick<ReportDetail, 'id' | 'locationOutsideMiagao'>;
}) {
  if (!text && !report.locationOutsideMiagao) return null;
  return (
    <span className="flex flex-wrap items-center gap-2">
      {text && <LocationLabel text={text} reportId={report.id} />}
      {report.locationOutsideMiagao && (
        <Badge
          variant="outline"
          className="border-warning text-warning"
          title="The pin is inside no barangay's boundary"
        >
          Outside Miagao
        </Badge>
      )}
    </span>
  );
}
