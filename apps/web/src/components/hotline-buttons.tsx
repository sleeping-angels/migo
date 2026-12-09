import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { Phone } from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { toTelHref } from '@/lib/format';

/** Tall enough for a thumb tap (44px+), even in a hurry. */
const touchTarget = 'h-11 px-4 text-base';

/** Where a resident calls while waiting on a report, or if something fails; side by side even on a phone. */
export function HotlineButtons() {
  return (
    <div className="grid grid-cols-2 gap-3">
      <a
        href={toTelHref('911')}
        className={cn(buttonVariants({ variant: 'destructive' }), touchTarget)}
      >
        <Phone data-icon="inline-start" />
        Call 911
      </a>
      <Link
        to="/info/hotlines"
        className={cn(buttonVariants({ variant: 'outline' }), touchTarget)}
      >
        All hotlines
      </Link>
    </div>
  );
}
