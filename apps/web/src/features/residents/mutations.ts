import { useMutation, useQueryClient } from '@tanstack/react-query';
import { ResidentUpdate, residentUpdateSchema } from '@repo/shared';
import { residentQueries } from './queries';
import { api } from '@/lib/api';
export function useUpdateResident(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (values: ResidentUpdate) =>
      api.patch(`/residents/${id}`, values, residentUpdateSchema),
    onSuccess: () =>
      queryClient.invalidateQueries({ queryKey: residentQueries.all() }),
  });
}
