import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { MapPin } from 'lucide-react';
import { IconText } from '@/components/icon-text';

/**
 * A place with a pin icon. Given a report, it links to the map centered on that
 * report; given a `point` instead, to the map pinned there. Leave both out inside
 * another link, or when there's nothing to show.
 */
export function LocationLabel({
  text,
  reportId,
  point,
  className,
}: {
  text: string;
  reportId?: string;
  point?: { lng: number; lat: number } | null;
  className?: string;
}) {
  const linked = !!reportId || !!point;
  const label = (
    <IconText
      icon={MapPin}
      className={cn(
        linked && 'underline-offset-4 group-hover/location:underline',
        className,
      )}
    >
      {text}
    </IconText>
  );
  if (!linked) return label;
  return (
    <Link
      to="/dashboard/map"
      search={
        reportId
          ? { report: reportId }
          : { lng: point!.lng, lat: point!.lat, place: text }
      }
      className="group/location"
    >
      {label}
    </Link>
  );
}
