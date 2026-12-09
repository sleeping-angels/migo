import { useQuery } from '@tanstack/react-query';
import { COLUMN_LABELS, columns } from './residents-directory-columns';
import { ResidentTable } from './residents-directory-data-table';
import { LoadError } from '@/components/load-error';
import { Skeleton } from '@/components/ui/skeleton';
import { residentQueries } from '../queries';

export function ResidentsDirectory() {
  const { data, isPending, isError, refetch } = useQuery(
    residentQueries.list(),
  );

  return (
    <div className="flex flex-col gap-4">
      {data ? (
        <p className="text-sm text-muted-foreground">
          {`${data.length} ${data.length === 1 ? 'resident' : 'residents'} in your community`}
        </p>
      ) : (
        <Skeleton className="h-5 w-48" />
      )}
      {isPending ? (
        <Skeleton className="h-64" />
      ) : isError ? (
        <LoadError what="residents" onRetry={() => void refetch()} />
      ) : (
        <ResidentTable
          columns={columns}
          data={data}
          columnLabels={COLUMN_LABELS}
        />
      )}
    </div>
  );
}
