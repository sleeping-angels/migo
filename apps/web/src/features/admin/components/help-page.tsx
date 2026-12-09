import { type ReportStatus, UNDO_STATUS_SECONDS } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { ArrowRight, Check, Minus } from 'lucide-react';
import type { ReactNode } from 'react';
import { ReportPin } from '@/components/report-pin';
import { SeverityBadge, StatusBadge } from '@/components/report-badges';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import { authQueries } from '@/features/auth';
import { ServiceStatus } from '@/features/health';
import { FacilityBadge } from '@/components/facility-pin';
import { FACILITY_KINDS, type FacilityKind } from '@/lib/facility-kinds';

type PageTo =
  | '/dashboard/incidents'
  | '/dashboard/map'
  | '/dashboard/residents'
  | '/dashboard/broadcasts'
  | '/dashboard/health'
  | '/dashboard/settings'
  | '/dashboard/admin/users'
  | '/dashboard/admin/incident-types'
  | '/dashboard/admin/agencies'
  | '/dashboard/admin/barangays'
  | '/dashboard/admin/knowledge'
  | '/dashboard/admin/office';

/* The main path a report takes, with what each step means. */
const flow: { status: ReportStatus; meaning: string }[] = [
  { status: 'pending', meaning: 'New. Call back to confirm.' },
  { status: 'validated', meaning: 'Real. Send help.' },
  { status: 'dispatched', meaning: 'Team on the way.' },
  { status: 'resolved', meaning: 'Situation handled.' },
  { status: 'closed', meaning: 'Nothing left to do.' },
];

const pinExamples = [
  { code: 'fire', name: 'Fire', severity: 'critical' },
  { code: 'flood', name: 'Flood', severity: 'moderate' },
] as const;

/* What each role can do. Admins can do everything. */
const roleRows: { task: string; responder: boolean }[] = [
  { task: 'Handle reports and use the map', responder: true },
  { task: 'Send advisories and surveys', responder: true },
  { task: 'Look up and correct residents', responder: true },
  { task: 'Add and remove staff', responder: false },
  { task: 'Incident types, agencies, barangays', responder: false },
  { task: 'FAQ answers and office info', responder: false },
];

function OpenLink({ to, children }: { to: PageTo; children: ReactNode }) {
  return (
    <Button
      variant="ghost"
      size="sm"
      nativeButton={false}
      render={<Link to={to} />}
    >
      {children}
      <ArrowRight data-icon="inline-end" />
    </Button>
  );
}

/** A titled task: an optional link to its page, then a bordered panel. */
function Section({
  title,
  to,
  linkLabel,
  badge,
  children,
}: {
  title: string;
  to?: PageTo;
  linkLabel?: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  return (
    <section className="flex flex-col gap-2">
      <div className="flex min-h-8 items-center justify-between gap-2">
        <h3 className="flex items-center gap-2 font-semibold">
          {title}
          {badge}
        </h3>
        {to && <OpenLink to={to}>{linkLabel}</OpenLink>}
      </div>
      <div className="flex flex-col gap-4 rounded-lg border p-4 text-sm">
        {children}
      </div>
    </section>
  );
}

/** Numbered steps. */
function Steps({ children }: { children: ReactNode[] }) {
  return (
    <ol className="flex flex-col gap-2.5">
      {children.map((step, i) => (
        <li key={i} className="flex items-start gap-3">
          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted text-xs font-medium">
            {i + 1}
          </span>
          <span className="pt-px">{step}</span>
        </li>
      ))}
    </ol>
  );
}

/** A visual next to what it means. */
function Row({ visual, children }: { visual: ReactNode; children: ReactNode }) {
  return (
    <div className="flex items-center gap-3">
      <div className="flex shrink-0 flex-wrap items-center gap-1">{visual}</div>
      <span className="text-muted-foreground">{children}</span>
    </div>
  );
}

/** Splits a panel's parts with a rule. */
function Divider() {
  return <hr />;
}

/** A tip under the steps. */
function Note({ children }: { children: ReactNode }) {
  return <p className="text-muted-foreground">{children}</p>;
}

/** Text as it appears on screen. */
function Ui({ children }: { children: ReactNode }) {
  return <span className="font-medium">{children}</span>;
}

function Group({ title, children }: { title: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-5">
      <h2 className="border-b pb-2 text-lg font-semibold">{title}</h2>
      {children}
    </div>
  );
}

function Yes() {
  return <Check aria-label="Yes" className="size-4 text-success" />;
}

function Roles({ role }: { role?: string }) {
  const you = (r: string) =>
    role === r && (
      <span className="font-normal text-muted-foreground"> (you)</span>
    );
  return (
    <Section title="Who can do what">
      <table className="w-full">
        <thead>
          <tr className="text-left">
            <th className="pb-2 font-normal text-muted-foreground">Task</th>
            <th className="w-32 pb-2 font-medium">
              Responder{you('responder')}
            </th>
            <th className="w-24 pb-2 font-medium">Admin{you('admin')}</th>
          </tr>
        </thead>
        <tbody>
          {roleRows.map(({ task, responder }) => (
            <tr key={task} className="border-t">
              <td className="py-2 pr-2">{task}</td>
              <td>
                {responder ? (
                  <Yes />
                ) : (
                  <Minus
                    aria-label="No"
                    className="size-4 text-muted-foreground"
                  />
                )}
              </td>
              <td>
                <Yes />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </Section>
  );
}

function ReportFlow() {
  return (
    <ol className="flex flex-col gap-2 md:flex-row md:items-start">
      {flow.map(({ status, meaning }, i) => (
        <li
          key={status}
          className="flex items-center gap-3 md:flex-1 md:flex-col md:items-start md:gap-1.5"
        >
          <div className="flex w-28 shrink-0 items-center md:w-full">
            <StatusBadge status={status} />
            {i < flow.length - 1 && (
              <ArrowRight
                aria-hidden
                className="mx-auto hidden size-4 text-muted-foreground md:block"
              />
            )}
          </div>
          <span className="text-muted-foreground md:pr-3">{meaning}</span>
        </li>
      ))}
    </ol>
  );
}

export function HelpPage() {
  const { data: session } = useQuery(authQueries.session());
  const role = session?.user.role ?? undefined;

  return (
    <div className="mx-auto flex w-full max-w-3xl flex-col gap-10 pb-8">
      <div>
        <h1 className="text-2xl font-semibold">Help</h1>
        <p className="text-sm text-muted-foreground">
          How to do each task in MIGO, step by step.
        </p>
      </div>

      <Group title="Reports">
        <Section
          title="Handle a report"
          to="/dashboard/incidents"
          linkLabel="Incidents"
        >
          <ReportFlow />
          <Row visual={<StatusBadge status="invalid" />}>
            Fake, duplicate or mistaken. Can’t be reopened.
          </Row>
          <Divider />
          <Steps>
            {[
              <>Pick a report in Incidents, then open it in full.</>,
              <>
                Press the next step: <Ui>Validate</Ui>, <Ui>Mark dispatched</Ui>
                , <Ui>Mark resolved</Ui>, <Ui>Close report</Ui>.
              </>,
              <>
                Wrong details? Press the pencil on <Ui>Details</Ui>.
              </>,
              <>
                Pressed the wrong step? Press <Ui>Undo</Ui> within{' '}
                {UNDO_STATUS_SECONDS} seconds.
              </>,
            ]}
          </Steps>
          <Note>
            Tip: on the <Ui>Board</Ui> tab, drag a card to its next column.
          </Note>
        </Section>

        <Section title="Read severity">
          <Row
            visual={
              <>
                <SeverityBadge severity="critical" />
                <SeverityBadge severity="high" />
                <SeverityBadge severity="moderate" />
                <SeverityBadge severity="low" />
              </>
            }
          >
            Most to least urgent.
          </Row>
          <Row visual={<SeverityBadge severity="high" estimated />}>
            Dashed: MIGO guessed it. Validating confirms it.
          </Row>
        </Section>

        <Section title="Log a call or walk-in">
          <Steps>
            {[
              <>
                Press <Ui>New report</Ui> at the top of any page.
              </>,
              <>Fill in what happened, where, and who is hurt.</>,
              <>Save. It shows in Incidents like any other report.</>,
            ]}
          </Steps>
        </Section>

        <Section title="Use the map" to="/dashboard/map" linkLabel="Map">
          <Row
            visual={
              <>
                {pinExamples.map(({ code, name, severity }) => (
                  <ReportPin
                    key={code}
                    report={{
                      incidentType: { id: code, code, name },
                      severity,
                    }}
                  />
                ))}
                <ReportPin report={{ incidentType: null, severity: null }} />
              </>
            }
          >
            Reports. Icon is the type, color the severity, grey not classified
            yet.
          </Row>
          <Row
            visual={(Object.keys(FACILITY_KINDS) as FacilityKind[]).map(
              (kind) => (
                <FacilityBadge key={kind} kind={kind} />
              ),
            )}
          >
            Facilities. Turn them on in <Ui>Show on map</Ui>.
          </Row>
          <Divider />
          <Steps>
            {[
              <>Type a barangay in the search box to jump to it.</>,
              <>
                For a street or landmark, type it and press <Kbd>Enter</Kbd>.
              </>,
            ]}
          </Steps>
        </Section>
      </Group>

      <Group title="Broadcasts">
        <Section
          title="Send an advisory"
          to="/dashboard/broadcasts"
          linkLabel="Broadcasts"
        >
          <Steps>
            {[
              <>
                Pick who gets it: click barangays on the map, or tick{' '}
                <Ui>Whole municipality</Ui>.
              </>,
              <>
                Narrow it by <Ui>Hazard classification</Ui> or{' '}
                <Ui>Land type</Ui> if needed.
              </>,
              <>
                Under <Ui>Advisory</Ui>, write a title and message, or start
                from a template.
              </>,
              <>
                Keep <Ui>Publish on the public site</Ui> on to post it at
                /advisories too.
              </>,
              <>
                Press <Ui>Send</Ui>. Open it from the list to see who got it.
              </>,
            ]}
          </Steps>
          <Note>
            <Ui>Outside window</Ui>: the resident hasn’t messaged MIGO in 24
            hours, so Messenger won’t deliver it.
          </Note>
        </Section>

        <Section
          title="Run a check-in survey"
          to="/dashboard/broadcasts"
          linkLabel="Broadcasts"
        >
          <Steps>
            {[
              <>Pick the barangays, the same way as an advisory.</>,
              <>
                Under <Ui>Check-in survey</Ui>, write the question and answer
                options, or start from a template.
              </>,
              <>
                Set <Ui>Respond by</Ui>, then press <Ui>Send survey</Ui>.
              </>,
              <>Open the survey to see answers and who hasn’t replied.</>,
              <>
                Someone needs help? Press <Ui>Escalate to report</Ui> on their
                answer.
              </>,
            ]}
          </Steps>
        </Section>
      </Group>

      <Group title="Residents">
        <Section
          title="Look up or correct a resident"
          to="/dashboard/residents"
          linkLabel="Residents"
        >
          <Steps>
            {[
              <>Open their name in Residents, or from one of their reports.</>,
              <>See their contact, address and every report they made.</>,
              <>
                Press <Ui>Edit profile</Ui> to fix their details.
              </>,
            ]}
          </Steps>
        </Section>
      </Group>

      <Group title="Compliance">
        <Section
          title="Export reports"
          badge={<Badge variant="secondary">Not built yet</Badge>}
        >
          <Note>
            Spreadsheets, situational reports and DROMIC exports are coming.
          </Note>
        </Section>
      </Group>

      {role === 'admin' && (
        <Group title="Admin">
          <Section
            title="Add or remove staff"
            to="/dashboard/admin/users"
            linkLabel="Users"
          >
            <Steps>
              {[
                <>
                  Press <Ui>Invite</Ui>, then enter their email and role.
                </>,
                <>
                  Copy the link and send it if it wasn’t emailed. It works once,
                  for 7 days.
                </>,
                <>
                  To remove someone, switch off <Ui>Active</Ui>. Their past work
                  stays.
                </>,
              ]}
            </Steps>
            <Note>
              Lost link? Revoke the invite under <Ui>Pending invites</Ui> and
              send a new one.
            </Note>
          </Section>

          <Section
            title="Change incident types"
            to="/dashboard/admin/incident-types"
            linkLabel="Incident types"
          >
            <Steps>
              {[
                <>Add or rename a type, and set its default severity.</>,
                <>
                  Retire a type to stop offering it. Old reports keep theirs.
                </>,
              ]}
            </Steps>
          </Section>

          <Section
            title="Update agency hotlines"
            to="/dashboard/admin/agencies"
            linkLabel="Agencies"
          >
            <Steps>
              {[
                <>Add an agency, or edit its number.</>,
                <>Retire agencies you no longer work with.</>,
              ]}
            </Steps>
          </Section>

          <Section
            title="Set barangay hazards"
            to="/dashboard/admin/barangays"
            linkLabel="Barangays"
          >
            <Steps>
              {[
                <>Mark each barangay coastal or upland, and set its hazards.</>,
                <>Advisories use these to reach the right barangays.</>,
              ]}
            </Steps>
          </Section>

          <Section
            title="Edit FAQ answers"
            to="/dashboard/admin/knowledge"
            linkLabel="Knowledge base"
          >
            <Steps>
              {[
                <>Add an answer with its title and language, or edit one.</>,
                <>Retire an answer to hide it from the FAQ and chat at once.</>,
              ]}
            </Steps>
          </Section>

          <Section
            title="Update office info"
            to="/dashboard/admin/office"
            linkLabel="Office info"
          >
            <Steps>
              {[
                <>Edit the address, hours, phone or staff, then save.</>,
                <>The public site and chat show it right away.</>,
              ]}
            </Steps>
          </Section>
        </Group>
      )}

      <Group title="System">
        <Section
          title="Check if MIGO is working"
          to="/dashboard/health"
          linkLabel="System status"
        >
          <Row visual={<ServiceStatus status="ok" />}>All good.</Row>
          <Row visual={<ServiceStatus status="unreachable" />}>
            Reports may not come in. Tell an admin and take calls directly.
          </Row>
          <Divider />
          <Note>
            Open it from your name at the bottom left, then{' '}
            <Ui>System status</Ui>.
          </Note>
        </Section>
      </Group>

      <Group title="Roles">
        <Roles role={role} />
      </Group>

      <Group title="Your account">
        <Section
          title="Change your settings"
          to="/dashboard/settings"
          linkLabel="Settings"
        >
          <dl className="grid grid-cols-[auto_1fr] gap-x-6 gap-y-2.5">
            <dt className="font-medium">Profile</dt>
            <dd className="text-muted-foreground">Your name.</dd>
            <dt className="font-medium">Account</dt>
            <dd className="text-muted-foreground">Your password.</dd>
            <dt className="font-medium">Preferences</dt>
            <dd className="text-muted-foreground">
              Theme and alert sounds, for this device only.
            </dd>
          </dl>
        </Section>
      </Group>
    </div>
  );
}
