import { Link } from '@tanstack/react-router';
import { RotateCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import type { BroadcastSummary } from '@repo/shared';
import { formatTime } from '@/lib/format';
import { formatDeliverySummary } from '../lib/delivery-summary';

type BroadcastCardProps = {
  id: string;
  sender: string;
  sentAt: Date;
  message: string;
  deliveries: BroadcastSummary['deliveries'];
  onResend: () => void;
  isResending?: boolean;
};

/** One sent broadcast; the whole card opens its page, and Resend sits above the link. */
export function BroadcastCard({
  id,
  sender,
  sentAt,
  message,
  deliveries,
  onResend,
  isResending = false,
}: BroadcastCardProps) {
  return (
    <article className="relative flex flex-col gap-2 rounded-xl border bg-card p-4 transition-colors hover:bg-muted/50">
      <div className="flex items-center justify-between gap-2">
        <p className="truncate text-xs text-muted-foreground">
          {sender} · {formatTime(sentAt)}
        </p>
        <span className="shrink-0 text-xs text-muted-foreground">
          {formatDeliverySummary(deliveries)}
        </span>
      </div>
      {/* The link's ::after stretches over the card, so the button stays a sibling, not nested in it. */}
      <Link
        to="/dashboard/broadcasts/$broadcastId"
        params={{ broadcastId: id }}
        className="text-sm whitespace-pre-wrap after:absolute after:inset-0 after:rounded-xl focus-visible:outline-none focus-visible:after:ring-3 focus-visible:after:ring-ring/50"
      >
        {message}
      </Link>
      <div className="flex justify-end">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          className="relative z-10"
          disabled={isResending}
          onClick={onResend}
        >
          <RotateCw data-icon="inline-start" />
          {isResending ? 'Resending…' : 'Resend'}
        </Button>
      </div>
    </article>
  );
}
