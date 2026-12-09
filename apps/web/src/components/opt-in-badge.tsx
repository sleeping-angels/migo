import { Badge } from '@/components/ui/badge';

/** Whether a resident receives advisories. */
export function OptInBadge({ optedIn }: { optedIn: boolean }) {
  return optedIn ? (
    <Badge className="bg-success/12 text-success">Opted in</Badge>
  ) : (
    <Badge variant="outline">Opted out</Badge>
  );
}
