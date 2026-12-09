import { defaultOfficeInfo } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { infoQueries } from '@/features/info';
import { FACILITIES, type Facility } from '../lib/facilities';

/**
 * The listed facilities and the MDRRMO office, pinned where its office info
 * says. The seeded defaults keep the office on the map while that loads.
 */
export function useFacilities(): Facility[] {
  const { data } = useQuery(infoQueries.office());
  const office = data ?? defaultOfficeInfo;
  return useMemo(
    () => [
      {
        kind: 'mdrrmo',
        name: office.name,
        ...office.location,
        place: office.address,
        contactNumber: office.phones[0],
        source: 'office',
      },
      ...FACILITIES,
    ],
    [office],
  );
}
