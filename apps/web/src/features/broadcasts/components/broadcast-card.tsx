import { Link } from '@tanstack/react-router';
import type { BroadcastListItem } from '@repo/shared';
import { cn } from 'cn';
import { Badge } from '@/components/ui/badge';
import { formatTime, label } from '@/lib/format';
import { formatDeliverySummary } from '../lib/delivery-summary';

/** One sent broadcast; the whole card opens its page. */
export function BroadcastCard({ broadcast }: { broadcast: BroadcastListItem }) {
  const target = [
    broadcast.target.barangays.length
      ? broadcast.target.barangays
          .map((barangay) => barangay.name ?? 'Unlisted barangay')
          .join(', ')
      : 'All barangays',
    ...broadcast.target.hazards.map(label),
    ...broadcast.target.landTypes.map(label),
  ].join(' · ');

  return (
    <article className="relative flex flex-col gap-1.5 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50">
      <div className="flex items-center gap-2">
        <Badge variant="secondary">{label(broadcast.kind)}</Badge>
        {!broadcast.isPublished && <Badge variant="outline">Unpublished</Badge>}
        <time
          dateTime={broadcast.sentAt.toISOString()}
          className="ml-auto shrink-0 text-xs text-muted-foreground"
        >
          {formatTime(broadcast.sentAt)}
        </time>
      </div>
      {/* The link's ::after stretches over the card, so the whole card opens it. */}
      <Link
        to="/dashboard/broadcasts/$broadcastId"
        params={{ broadcastId: broadcast.id }}
        className="text-sm after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
      >
        {broadcast.title && (
          <span className="block font-medium">{broadcast.title}</span>
        )}
        <span
          className={cn(
            'line-clamp-2 whitespace-pre-wrap',
            broadcast.title && 'text-muted-foreground',
          )}
        >
          {broadcast.messageBody}
        </span>
      </Link>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs text-muted-foreground">
        <span className="min-w-0 truncate">
          {target} · by {broadcast.createdBy.name}
        </span>
        <span className="shrink-0">
          {formatDeliverySummary(broadcast.deliveries)}
        </span>
      </div>
    </article>
  );
}
