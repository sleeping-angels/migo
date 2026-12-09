import { ExternalLink } from 'lucide-react';
import { ContactNumber } from '@/components/contact-number';
import { IconText } from '@/components/icon-text';
import { LocationLabel } from '@/components/location-label';
import { MarkerPopup } from '@/components/ui/map';
import { FACILITY_KINDS } from '@/lib/facility-kinds';
import { type Facility, osmUrl } from '../lib/facilities';

/** A facility pin's popup: name, kind, barangay, number and source. */
export function FacilityPopup({ facility }: { facility: Facility }) {
  const source = osmUrl(facility.source);
  return (
    <MarkerPopup className="flex w-60 max-w-none flex-col gap-2" closeButton>
      <div className="pr-6">
        <h3 className="font-medium">{facility.name}</h3>
        <p className="text-xs text-muted-foreground">
          {FACILITY_KINDS[facility.kind].one}
        </p>
      </div>
      <div className="flex flex-col gap-1 text-sm">
        <LocationLabel text={facility.place} />
        {facility.contactNumber && (
          <ContactNumber number={facility.contactNumber} />
        )}
      </div>
      {source && (
        <a
          href={source}
          target="_blank"
          rel="noreferrer"
          className="text-xs text-muted-foreground underline-offset-4 hover:underline"
        >
          <IconText icon={ExternalLink}>View on OpenStreetMap</IconText>
        </a>
      )}
    </MarkerPopup>
  );
}
