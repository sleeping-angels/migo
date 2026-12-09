import { useQuery } from '@tanstack/react-query';
import { LoadError } from '@/components/load-error';
import {
  Accordion,
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/components/ui/accordion';
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from '@/components/ui/empty';
import { Skeleton } from '@/components/ui/skeleton';
import { infoQueries } from '../queries';

/** Knowledge-base answers MDRRMO maintains, the same entries chat answers from. */
export function FaqPage() {
  const { data, isPending, isError, refetch } = useQuery(infoQueries.faq());

  return (
    <div className="flex flex-col gap-6">
      <h1 className="text-2xl font-semibold">Frequently asked questions</h1>

      {isPending &&
        [0, 1, 2].map((i) => <Skeleton key={i} className="h-12 rounded-xl" />)}

      {isError && <LoadError what="answers" onRetry={() => void refetch()} />}

      {data?.length === 0 && (
        <Empty>
          <EmptyHeader>
            <EmptyTitle>No answers yet</EmptyTitle>
            <EmptyDescription>
              MDRRMO hasn't published any answers yet. For emergencies, call
              911.
            </EmptyDescription>
          </EmptyHeader>
        </Empty>
      )}

      {!!data?.length && (
        <Accordion multiple className="rounded-xl border bg-card px-4">
          {data.map((entry) => (
            <AccordionItem key={entry.id} value={entry.id}>
              <AccordionTrigger>{entry.title}</AccordionTrigger>
              <AccordionContent>{entry.body}</AccordionContent>
            </AccordionItem>
          ))}
        </Accordion>
      )}
    </div>
  );
}
