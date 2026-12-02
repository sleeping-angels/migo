import { useMutation, useQueryClient } from '@tanstack/react-query';
import {
  ResidentUpdate,
  residentUpdateSchema,
  residentProfileSchema,
} from '@repo/shared';
import { residentQueries } from './queries';
import { api } from '@/lib/api';

/** Saves every editable field of one resident; the API returns the new profile. */
export function useUpdateResident(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ResidentUpdate) =>
      api.put(`/residents/${id}`, values, residentProfileSchema),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: residentQueries.all() }),
  });
}
