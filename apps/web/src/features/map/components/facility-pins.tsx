import { MapMarker, MarkerContent } from '@/components/ui/map';
import { FacilityPin } from '@/components/facility-pin';
import type { FacilityKind } from '@/lib/facility-kinds';
import { useFacilities } from '../hooks/use-facilities';
import { FacilityPopup } from './facility-popup';

/** A pin with a popup for each facility of the shown `kinds`. */
export function FacilityPins({ kinds }: { kinds: FacilityKind[] }) {
  return useFacilities()
    .filter((facility) => kinds.includes(facility.kind))
    .map((facility) => (
      <MapMarker
        key={facility.source}
        longitude={facility.lng}
        latitude={facility.lat}
        className="z-0"
      >
        <MarkerContent>
          <FacilityPin kind={facility.kind} name={facility.name} />
        </MarkerContent>
        <FacilityPopup facility={facility} />
      </MapMarker>
    ));
}
