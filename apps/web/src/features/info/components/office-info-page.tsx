import { defaultOfficeInfo } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { buttonVariants } from '@/components/ui/button';
import { toTelHref } from '@/lib/format';
import { infoQueries } from '../queries';

/** Office contact details, location and staff roles (FR18). */
export function OfficeInfoPage() {
  const { data } = useQuery(infoQueries.office());
  // The static defaults keep the emergency page readable when the API is down.
  const info = data ?? defaultOfficeInfo;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{info.name}</h1>

      <section
        aria-labelledby="office-details"
        className="flex flex-col gap-4 rounded-xl border bg-card p-4"
      >
        <h2 id="office-details" className="text-lg font-semibold">
          Office
        </h2>
        <dl className="flex flex-col gap-3">
          <div>
            <dt className="text-sm text-muted-foreground">Address</dt>
            <dd>{info.address}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Hours</dt>
            <dd>{info.hours}</dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Phone</dt>
            <dd>
              <a
                href={toTelHref(info.phone)}
                className="underline-offset-4 hover:underline"
              >
                {info.phone}
              </a>
            </dd>
          </div>
          <div>
            <dt className="text-sm text-muted-foreground">Facebook</dt>
            <dd>{info.facebook}</dd>
          </div>
        </dl>
      </section>

      {/* Placeholder until the office location gets a map embed. */}
      <div className="flex h-32 items-center justify-center rounded-xl bg-muted text-sm text-muted-foreground">
        Office location map
      </div>

      <section
        aria-labelledby="office-staff"
        className="flex flex-col gap-1 rounded-xl border bg-card p-4"
      >
        <h2 id="office-staff" className="text-lg font-semibold">
          Staff
        </h2>
        <p className="text-muted-foreground">{info.staff}</p>
      </section>

      <Link
        to="/info/hotlines"
        className={cn(
          buttonVariants({ variant: 'outline' }),
          'h-11 w-full text-base',
        )}
      >
        Emergency hotlines
      </Link>
    </div>
  );
}
