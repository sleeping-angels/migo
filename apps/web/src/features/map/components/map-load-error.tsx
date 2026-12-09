import { cn } from 'cn';
import { Button } from '@/components/ui/button';

/** A small failed-load notice with a retry, to float over a map. */
export function MapLoadError({
  onRetry,
  className,
}: {
  onRetry: () => void;
  className?: string;
}) {
  return (
    <div
      role="alert"
      className={cn(
        'flex items-center justify-between gap-2 rounded-md border bg-background py-1 pr-1 pl-3 text-sm shadow-sm',
        className,
      )}
    >
      Couldn't load reports.
      <Button size="sm" variant="outline" onClick={onRetry}>
        Try again
      </Button>
    </div>
  );
}
