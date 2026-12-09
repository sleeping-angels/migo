import {
  CHAT_FLOW,
  OPEN_REPORT_MINUTES,
  type ChatStep,
  type ChatStepId,
  REPORT_STATUS_TRANSITIONS,
  type ReportStatus,
} from '@repo/shared';
import { LayoutDashboard, Maximize2, Sparkles } from 'lucide-react';
import { useState } from 'react';
import { FlowDiagram, type FlowDiagramNode } from '@/components/flow-diagram';
import { StatusBadge } from '@/components/report-badges';
import { Badge } from '@/components/ui/badge';
import { Bubble, BubbleContent, BubbleGroup } from '@/components/ui/bubble';
import { Button } from '@/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { STATUS_ACTION_LABELS } from '@/features/triage';

/** What each status means, in the order a report moves through them. */
const STATUS_MEANINGS: Record<ReportStatus, string> = {
  pending: 'New. Call back to confirm.',
  validated: 'Real. Send help.',
  dispatched: 'Team on the way.',
  resolved: 'Situation handled.',
  closed: 'Nothing left to do.',
  invalid: 'Fake, duplicate or mistaken. Can’t be reopened.',
};

const statuses = Object.keys(REPORT_STATUS_TRANSITIONS) as ReportStatus[];

const statusNodes: FlowDiagramNode[] = statuses.map((status) => ({
  id: status,
  kind: REPORT_STATUS_TRANSITIONS[status].length ? undefined : 'end',
  content: (
    <div className="flex flex-col items-start gap-1">
      <StatusBadge status={status} />
      <span className="text-xs text-muted-foreground">
        {STATUS_MEANINGS[status]}
      </span>
    </div>
  ),
}));

const statusEdges = statuses.flatMap((from) =>
  REPORT_STATUS_TRANSITIONS[from].map((to) => ({
    source: from,
    target: to,
    label: STATUS_ACTION_LABELS[to],
  })),
);

const STATUS_NODE_SIZE = { width: 190, height: 64 };

/** Every status and the buttons that move a report between them. */
export function StatusFlow() {
  return (
    <FlowDiagram
      label="How a report moves between statuses"
      nodes={statusNodes}
      edges={statusEdges}
      nodeSize={STATUS_NODE_SIZE}
      className="h-[460px]"
    />
  );
}

const stepById = new Map(CHAT_FLOW.steps.map((step) => [step.id, step]));

const chatNodes: FlowDiagramNode[] = CHAT_FLOW.steps.map((step) => ({
  id: step.id,
  kind: step.kind,
  content: (
    <div className="flex flex-col gap-0.5">
      <span className="flex items-center gap-1.5 text-sm font-medium">
        <span className="flex-1 leading-tight">{step.title}</span>
        {step.readsMessage && (
          <Sparkles
            aria-label="MIGO reads the message"
            className="size-3.5 shrink-0 text-primary"
          />
        )}
        {step.dashboard && (
          <LayoutDashboard
            aria-label="Changes the dashboard"
            className="size-3.5 shrink-0 text-muted-foreground"
          />
        )}
      </span>
      {step.options && (
        <span className="truncate text-xs text-muted-foreground">
          {step.options.join(' · ')}
        </span>
      )}
    </div>
  ),
}));

const chatEdges = CHAT_FLOW.transitions.map(({ from, to, when }) => ({
  source: from,
  target: to,
  label: when,
}));

/** A step and the steps it leads to or comes from, for zooming in on it. */
function neighborhood(id: ChatStepId) {
  const ids = new Set<string>([id]);
  for (const { from, to } of CHAT_FLOW.transitions) {
    if (from === id) ids.add(to);
    if (to === id) ids.add(from);
  }
  return [...ids];
}

/** One step: what MIGO says and offers, and where the chat goes next. */
function StepDetails({
  step,
  onSelect,
}: {
  step: ChatStep;
  onSelect: (id: ChatStepId) => void;
}) {
  const next = CHAT_FLOW.transitions.filter((t) => t.from === step.id);
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-4 text-sm">
      <div className="flex flex-col gap-1">
        <h4 className="font-semibold">{step.title}</h4>
        <p className="text-muted-foreground">{step.summary}</p>
      </div>
      {step.says && (
        <BubbleGroup aria-label="MIGO says">
          {step.says.map((text) => (
            <Bubble key={text} variant="muted">
              <BubbleContent className="whitespace-pre-line">
                {text}
              </BubbleContent>
            </Bubble>
          ))}
        </BubbleGroup>
      )}
      {step.options && (
        <div className="flex flex-wrap gap-1.5" aria-label="Buttons offered">
          {step.options.map((option) => (
            <Badge key={option} variant="outline">
              {option}
            </Badge>
          ))}
        </div>
      )}
      {step.readsMessage && (
        <p className="flex items-start gap-2 text-muted-foreground">
          <Sparkles className="mt-0.5 size-4 shrink-0 text-primary" />
          MIGO reads what the resident types here on its own, so they don’t have
          to use the buttons.
        </p>
      )}
      {step.dashboard && (
        <p className="flex items-start gap-2">
          <LayoutDashboard className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          {step.dashboard}
        </p>
      )}
      {next.length > 0 && (
        <div className="flex flex-col gap-1.5 border-t pt-3">
          <span className="text-muted-foreground">Next</span>
          <ul className="flex flex-col gap-1">
            {next.map(({ to, when }) => (
              <li key={to} className="flex items-center gap-2">
                <span className="text-muted-foreground">{when}:</span>
                <Button
                  variant="link"
                  size="sm"
                  className="h-auto p-0"
                  onClick={() => onSelect(to)}
                >
                  {stepById.get(to)!.title}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

/** The chat diagram beside the selected step's details. */
function ChatFlowView({
  selected,
  onSelect,
  tall = false,
}: {
  selected: ChatStepId;
  onSelect: (id: ChatStepId) => void;
  tall?: boolean;
}) {
  return (
    <div
      className={
        tall ? 'grid h-full min-h-0 gap-4 md:grid-cols-[1fr_320px]' : 'contents'
      }
    >
      <FlowDiagram
        label="How a resident's chat with MIGO goes"
        nodes={chatNodes}
        edges={chatEdges}
        selectedId={selected}
        onSelect={(id) => onSelect(id as ChatStepId)}
        focus={tall ? undefined : neighborhood(selected)}
        className={tall ? 'h-full min-h-[400px]' : 'h-[420px]'}
      />
      <div className={tall ? 'overflow-y-auto' : undefined}>
        <StepDetails step={stepById.get(selected)!} onSelect={onSelect} />
      </div>
    </div>
  );
}

/**
 * How residents report through chat: each step MIGO takes them through,
 * from `CHAT_FLOW`. Pick a step to see what MIGO says there.
 */
export function ChatFlow() {
  const [selected, setSelected] = useState<ChatStepId>('message');
  const [expanded, setExpanded] = useState(false);
  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-muted-foreground">
          Pick a step to see what MIGO says there.{' '}
          <span className="inline-flex items-center gap-1">
            <Sparkles className="size-3.5 text-primary" /> MIGO reads the
            message
          </span>
          {' · '}
          <span className="inline-flex items-center gap-1">
            <LayoutDashboard className="size-3.5" /> Changes the dashboard
          </span>
        </p>
        <Button variant="outline" size="sm" onClick={() => setExpanded(true)}>
          <Maximize2 data-icon="inline-start" />
          Full screen
        </Button>
      </div>
      <ChatFlowView selected={selected} onSelect={setSelected} />
      <p className="text-muted-foreground">
        At any step, residents can send{' '}
        {CHAT_FLOW.anytime.map((command, i) => (
          <span key={command}>
            {i > 0 && (i === CHAT_FLOW.anytime.length - 1 ? ' or ' : ', ')}
            <span className="font-medium text-foreground">{command}</span>
          </span>
        ))}
        . A report stops taking chat messages {OPEN_REPORT_MINUTES} minutes
        after the resident’s last one, or once you move it out of Pending; their
        next message starts a new report.
      </p>
      <Dialog open={expanded} onOpenChange={setExpanded}>
        <DialogContent className="flex h-[90svh] max-w-[95vw] flex-col sm:max-w-[95vw]">
          <DialogHeader>
            <DialogTitle>How residents report in chat</DialogTitle>
            <DialogDescription>
              Pick a step to see what MIGO says there.
            </DialogDescription>
          </DialogHeader>
          <div className="min-h-0 flex-1">
            <ChatFlowView selected={selected} onSelect={setSelected} tall />
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
