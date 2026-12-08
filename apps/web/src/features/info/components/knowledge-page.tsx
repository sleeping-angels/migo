import { useQuery } from '@tanstack/react-query';
import { Plus } from 'lucide-react';
import { useState } from 'react';
import { LoadError } from '@/components/load-error';
import { Button } from '@/components/ui/button';
import { Skeleton } from '@/components/ui/skeleton';
import { useCreateKnowledgeEntryMutation } from '../mutations';
import { infoQueries } from '../queries';
import { KnowledgeEntryDialog } from './knowledge-entry-dialog';
import { KnowledgeTable } from './knowledge-table';

/** Admins add, edit and retire the answers `/faq` and chat use (FR17). */
export function KnowledgePage() {
  const { data, isPending, isError, refetch } = useQuery(
    infoQueries.knowledge(),
  );
  const create = useCreateKnowledgeEntryMutation();
  const [adding, setAdding] = useState(false);

  return (
    <div className="flex flex-col gap-4">
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold">Knowledge base</h1>
          <p className="text-sm text-muted-foreground">
            Answers residents see on the FAQ and in chat.
          </p>
        </div>
        <Button onClick={() => setAdding(true)}>
          <Plus data-icon="inline-start" />
          Add answer
        </Button>
        <KnowledgeEntryDialog
          open={adding}
          onOpenChange={setAdding}
          title="Add answer"
          submitLabel="Add"
          onSave={(values) => create.mutateAsync(values)}
        />
      </div>
      {isPending ? (
        <Skeleton className="h-64" />
      ) : isError ? (
        <LoadError what="answers" onRetry={() => void refetch()} />
      ) : (
        <KnowledgeTable data={data} />
      )}
    </div>
  );
}
