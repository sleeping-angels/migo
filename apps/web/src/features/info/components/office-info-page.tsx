import { defaultOfficeInfo, formatOfficeHours } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { FacilityPin } from '@/components/facility-pin';
import { Map as AppMap } from '@/components/map';
import { buttonVariants } from '@/components/ui/button';
import { MapControls, MapMarker, MarkerContent } from '@/components/ui/map';
import { toTelHref } from '@/lib/format';
import { infoQueries } from '../queries';

const OFFICE_ZOOM = 16;

const link = 'underline-offset-4 hover:underline';

/** "https://www.facebook.com/MDRRMOMiagao/" → "facebook.com/MDRRMOMiagao". */
function displayUrl(url: string) {
  const { hostname, pathname } = new URL(url);
  return `${hostname.replace(/^www\./, '')}${pathname.replace(/\/$/, '')}`;
}

/** A titled card on the page. */
function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: React.ReactNode;
}) {
  return (
    <section
      aria-labelledby={id}
      className="flex flex-col gap-3 rounded-xl border bg-card p-4"
    >
      <h2 id={id} className="text-lg font-semibold">
        {title}
      </h2>
      {children}
    </section>
  );
}

/** Office contact details, location and staff roles (FR18). */
export function OfficeInfoPage() {
  const { data } = useQuery(infoQueries.office());
  // The static defaults keep the emergency page readable when the API is down.
  const info = data ?? defaultOfficeInfo;
  const { lng, lat } = info.location;

  return (
    <div className="flex flex-col gap-4">
      <h1 className="text-2xl font-semibold">{info.name}</h1>

      <Section id="office-address" title="Address">
        <p>{info.address}</p>
        <div className="h-56 overflow-hidden rounded-lg border">
          {/* `center` only applies on mount, so a moved office gets a new map. */}
          <AppMap
            key={`${lng},${lat}`}
            className="size-full"
            center={[lng, lat]}
            zoom={OFFICE_ZOOM}
          >
            <MapMarker longitude={lng} latitude={lat}>
              <MarkerContent>
                <FacilityPin kind="mdrrmo" name={info.name} />
              </MarkerContent>
            </MapMarker>
            <MapControls />
          </AppMap>
        </div>
      </Section>

      <Section id="office-hours" title="Hours">
        <ul className="flex flex-col gap-1">
          {formatOfficeHours(info.hours).map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </Section>

      <Section id="office-contact" title="Contact">
        <dl className="flex flex-col gap-3">
          <div>
            <dt className="text-sm text-muted-foreground">Phone</dt>
            {info.phones.map((phone) => (
              <dd key={phone}>
                <a href={toTelHref(phone)} className={link}>
                  {phone}
                </a>
              </dd>
            ))}
          </div>
          {info.facebook && (
            <div>
              <dt className="text-sm text-muted-foreground">Facebook</dt>
              <dd>
                <a
                  href={info.facebook}
                  target="_blank"
                  rel="noreferrer"
                  className={link}
                >
                  {displayUrl(info.facebook)}
                </a>
              </dd>
            </div>
          )}
        </dl>
      </Section>

      <Section id="office-staff" title="Staff">
        <ul className="flex flex-col gap-1">
          {info.staff.map(({ role, name }, index) => (
            <li key={`${index}-${role}`}>
              {role}
              {name && <span className="text-muted-foreground"> · {name}</span>}
            </li>
          ))}
        </ul>
      </Section>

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
