import {
  type Announcements,
  DndContext,
  type DragEndEvent,
  DragOverlay,
  type KeyboardCoordinateGetter,
  KeyboardSensor,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
} from '@dnd-kit/core';
import {
  canChangeStatus,
  REPORT_STATUS_TRANSITIONS,
  reportStatusSchema,
  type ReportFeedItem,
  type ReportStatus,
} from '@repo/shared';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import { ScrollArea } from '@/components/ui/scroll-area';
import { type ComponentProps, type ReactNode, useState } from 'react';
import { IncidentTypeLabel } from '@/components/incident-type-label';
import { LocationLabel } from '@/components/location-label';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { Card } from '@/components/ui/card';
import { useIsMobile } from '@/hooks/use-mobile';
import { formatLocation, formatTime, formatTimeAgo, label } from '@/lib/format';
import { useMoveStatus } from '../hooks/use-move-status';
import { useNow } from '@/hooks/use-now';
import { isNewReport } from '../lib/is-new-report';
import { NewDot } from './new-dot';

/** Puts each report under its status, keeping the incoming order; every status gets a column. */
function groupByStatus(reports: ReportFeedItem[]) {
  const columns = Object.fromEntries(
    reportStatusSchema.options.map((status) => [status, []]),
  ) as unknown as Record<ReportStatus, ReportFeedItem[]>;
  for (const report of reports) columns[report.status].push(report);
  return columns;
}

/** The card a drag carries, read back by the columns and the announcements. */
function draggedReport(
  data: { current?: Record<string, unknown> } | undefined,
) {
  return data?.current?.report as ReportFeedItem | undefined;
}

/** "Flood, pending": how a screen reader names a card. */
function cardName(report: ReportFeedItem | undefined) {
  if (!report) return 'Report';
  return `${report.incidentType?.name ?? 'Report'}, ${report.status}`;
}

/** Arrow keys jump straight to the next legal column instead of nudging 25px. */
const nextColumn: KeyboardCoordinateGetter = (
  event,
  { context: { collisionRect, droppableRects, droppableContainers } },
) => {
  if (!collisionRect) return;
  if (event.code !== 'ArrowRight' && event.code !== 'ArrowLeft') return;
  event.preventDefault();
  const center = collisionRect.left + collisionRect.width / 2;
  // Illegal columns are disabled droppables, so they're skipped.
  const columns = droppableContainers
    .getEnabled()
    .map((container) => droppableRects.get(container.id))
    .filter((rect) => rect !== undefined)
    .sort((a, b) => a.left - b.left);
  const target =
    event.code === 'ArrowRight'
      ? columns.find((rect) => rect.left > center)
      : columns.findLast((rect) => rect.right < center);
  if (!target) return;
  return {
    x: target.left + (target.width - collisionRect.width) / 2,
    y: collisionRect.top,
  };
};

const announcements: Announcements = {
  onDragStart: ({ active }) =>
    `Picked up ${cardName(draggedReport(active.data))}.`,
  onDragOver: ({ active, over }) =>
    over
      ? `${cardName(draggedReport(active.data))} is over ${label(String(over.id))}.`
      : `${cardName(draggedReport(active.data))} is not over a column it can move to.`,
  onDragEnd: ({ active, over }) =>
    over
      ? `Dropped ${cardName(draggedReport(active.data))} on ${label(String(over.id))}.`
      : `${cardName(draggedReport(active.data))} was put back.`,
  onDragCancel: ({ active }) =>
    `Cancelled. ${cardName(draggedReport(active.data))} was put back.`,
};

/**
 * The board view: one column per status in lifecycle order, each with a
 * count. Reports arrive already searched and sorted. Dragging a card to a
 * legal column moves it once the API agrees, then offers Undo; phones don't drag.
 */
export function ReportBoard({
  reports,
  selectedId,
}: {
  reports: ReportFeedItem[];
  selectedId?: string;
}) {
  // Rerender every minute so "New" and "5 minutes ago" stay true.
  const now = useNow();
  const isMobile = useIsMobile();
  const columns = groupByStatus(reports);
  const { move } = useMoveStatus();
  const [dragged, setDragged] = useState<ReportFeedItem>();

  const sensors = useSensors(
    // A short move first, so a click still opens the quick view.
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    // Space picks up and drops; Enter stays the link's.
    useSensor(KeyboardSensor, {
      coordinateGetter: nextColumn,
      keyboardCodes: {
        start: ['Space'],
        cancel: ['Escape'],
        end: ['Space'],
      },
    }),
  );

  function onDragEnd({ active, over }: DragEndEvent) {
    setDragged(undefined);
    const report = draggedReport(active.data);
    const to = over?.id as ReportStatus | undefined;
    // The card stays put until the API saves the move and the list refetches.
    if (report && to && canChangeStatus(report.status, to)) {
      move(report.id, report.status, to);
    }
  }

  return (
    <DndContext
      sensors={isMobile ? [] : sensors}
      accessibility={{
        announcements,
        screenReaderInstructions: {
          draggable:
            'Press space to pick up the card, the arrow keys to move it to another status, space to drop it, or escape to cancel. Press enter to open it.',
        },
      }}
      onDragStart={({ active }) => setDragged(draggedReport(active.data))}
      onDragEnd={onDragEnd}
      onDragCancel={() => setDragged(undefined)}
    >
      {/* Scrolls sideways on every screen: six columns are wider than most. */}
      <ScrollArea orientation="horizontal" className="h-full">
        <div className="flex h-full gap-3 p-3">
          {reportStatusSchema.options.map((status) => (
            <BoardColumn
              key={status}
              status={status}
              count={columns[status].length}
              dragged={dragged}
            >
              {columns[status].map((report) => (
                <li
                  key={report.id}
                  className="animate-in fade-in slide-in-from-top-1 duration-300 motion-reduce:animate-none"
                >
                  <BoardCard
                    report={report}
                    now={now}
                    selected={report.id === selectedId}
                    canDrag={!isMobile}
                  />
                </li>
              ))}
            </BoardColumn>
          ))}
        </div>
      </ScrollArea>
      {/* A copy that follows the pointer, so no column's scroll clips it. */}
      <DragOverlay>
        {dragged && <CardBody report={dragged} now={now} selected={false} />}
      </DragOverlay>
    </DndContext>
  );
}

/** A status column; while a card is dragged, only the legal ones accept it. */
function BoardColumn({
  status,
  count,
  dragged,
  children,
}: {
  status: ReportStatus;
  count: number;
  dragged?: ReportFeedItem;
  children: ReactNode;
}) {
  const legal = dragged ? canChangeStatus(dragged.status, status) : false;
  const { setNodeRef, isOver } = useDroppable({
    id: status,
    disabled: !legal,
  });

  return (
    <section
      ref={setNodeRef}
      aria-label={`${label(status)} reports`}
      className={cn(
        'flex w-64 shrink-0 flex-col gap-2 rounded-lg bg-muted/50 p-2 transition-opacity',
        // Legal targets get a ring; the rest fade, except the card's own column.
        dragged && legal && 'ring-2 ring-primary/40',
        dragged && legal && isOver && 'bg-primary/10 ring-primary',
        dragged && !legal && dragged.status !== status && 'opacity-40',
      )}
    >
      <header className="flex items-center justify-between px-1">
        <StatusBadge status={status} />
        <span className="text-sm text-muted-foreground tabular-nums">
          {count}
        </span>
      </header>
      {/* A styled scrollbar instead of the browser's; the padding keeps the cards' rings, drawn outside them, from being clipped. */}
      <ScrollArea className="min-h-0 flex-1">
        <ul className="flex flex-col gap-2 p-px pr-3">{children}</ul>
      </ScrollArea>
      {!count && (
        <p className="px-1 text-sm text-muted-foreground">No reports</p>
      )}
    </section>
  );
}

/** A card the responder can drag, unless its report can't move any further. */
function BoardCard({
  report,
  now,
  selected,
  canDrag,
}: {
  report: ReportFeedItem;
  now: Date;
  selected: boolean;
  canDrag: boolean;
}) {
  // Closed and invalid have no next status.
  const draggable =
    canDrag && REPORT_STATUS_TRANSITIONS[report.status].length > 0;
  const { setNodeRef, listeners, attributes, isDragging } = useDraggable({
    id: report.id,
    data: { report },
    disabled: !draggable,
    // The card stays a link in the normal tab order.
    attributes: {
      role: 'link',
      tabIndex: 0,
      roleDescription: 'draggable card',
    },
  });

  return (
    <CardLink
      reportId={report.id}
      selected={selected}
      ref={setNodeRef}
      className={cn(isDragging && 'opacity-40')}
      // Only a card that drags gets the drag attributes: a disabled one would read as a disabled link.
      {...(draggable && { ...listeners, ...attributes })}
    >
      <CardBody report={report} now={now} selected={selected} />
    </CardLink>
  );
}

/** One card: type and severity, the first message, location and received time. */
function CardBody({
  report,
  now,
  selected,
}: {
  report: ReportFeedItem;
  now: Date;
  selected: boolean;
}) {
  const location = formatLocation(report.locationText, report.barangay?.name);

  return (
    <Card
      size="sm"
      className={cn(
        'gap-1.5 px-3 transition-colors hover:bg-muted/50',
        selected && 'bg-muted',
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          {isNewReport(report.createdAt, now) && <NewDot />}
          <IncidentTypeLabel type={report.incidentType} />
        </h3>
        <div className="flex shrink-0 gap-1">
          {report.severity && (
            <SeverityBadge
              severity={report.severity}
              estimated={report.severityEstimated}
            />
          )}
        </div>
      </div>
      <p className="truncate" title={report.firstMessage ?? undefined}>
        {report.firstMessage ?? 'No message'}
      </p>
      <div className="flex flex-col gap-0.5 text-xs text-muted-foreground">
        {/* Plain, not a link: the whole card already is one. */}
        {location && <LocationLabel text={location} className="truncate" />}
        <time
          dateTime={report.createdAt.toISOString()}
          title={formatTime(report.createdAt)}
        >
          {formatTimeAgo(report.createdAt)}
        </time>
      </div>
    </Card>
  );
}

/** Opens the quick view beside the board, or the full page on a phone. */
function CardLink({
  reportId,
  selected,
  className,
  children,
  ...props
}: {
  reportId: string;
  selected: boolean;
  className?: string;
  children: ReactNode;
} & Omit<ComponentProps<'a'>, 'children' | 'className'>) {
  const isMobile = useIsMobile();

  if (isMobile) {
    return (
      <Link
        to="/dashboard/incidents/$reportId"
        params={{ reportId }}
        className={cn('block', className)}
        {...props}
      >
        {children}
      </Link>
    );
  }
  return (
    <Link
      to="."
      // Keeps ?view and ?sort; only the report changes.
      search={(prev: Record<string, unknown>) => ({
        ...prev,
        report: reportId,
      })}
      className={cn('block', className)}
      aria-current={selected ? 'page' : undefined}
      {...props}
    >
      {children}
    </Link>
  );
}
