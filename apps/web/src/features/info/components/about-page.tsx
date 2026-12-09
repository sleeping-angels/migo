import { defaultOfficeInfo } from '@repo/shared';
import { useQuery } from '@tanstack/react-query';
import { Link } from '@tanstack/react-router';
import { cn } from 'cn';
import {
  MessageCircle,
  NotebookPen,
  PhoneCall,
  TriangleAlert,
} from 'lucide-react';
import type { ReactNode } from 'react';
import { buttonVariants } from '@/components/ui/button';
import { MESSENGER_URL } from '@/lib/env';
import { toTelHref } from '@/lib/format';
import { infoQueries } from '../queries';

/** Tall enough for a thumb tap (44px+), even in a hurry. */
const touchTarget = 'h-11 px-4 text-base';
const link = 'font-medium underline underline-offset-4';

const steps: { title: string; body: ReactNode }[] = [
  {
    title: 'Send a report',
    body: 'Message the MIGO Page on Messenger, or fill in the report form on this site.',
  },
  {
    title: 'Answer a few questions',
    body: 'MIGO asks what happened, where, and whether anyone is hurt.',
  },
  {
    title: 'Get your tracking link',
    body: 'When your report is sent, you get a status link and a tracking code.',
  },
  {
    title: 'Responders take over',
    body: 'MDRRMO responders review your report, and refer it to the fire station, police or health office when needed. They may message you for details.',
  },
  {
    title: 'Track your report',
    body: (
      <>
        Open your status link, or enter your tracking code on the{' '}
        <Link to="/" className={link}>
          home page
        </Link>
        , to see where your report stands.
      </>
    ),
  },
];

/** What MIGO is, who runs it and how reporting works, for people new to it. */
export function AboutPage() {
  const { data } = useQuery(infoQueries.office());
  const office = data ?? defaultOfficeInfo;
  return (
    <article className="flex max-w-prose flex-col gap-8 text-pretty">
      <header className="flex flex-col gap-2">
        <h1 className="text-2xl font-semibold">About MIGO</h1>
        <p>
          MIGO, the Miagao Incident Gateway for Operations, is how residents of
          Miagao, Iloilo report incidents to the Municipal Disaster Risk
          Reduction and Management Office (MDRRMO). It is run by MDRRMO Miagao.
        </p>
        <p className="text-muted-foreground">
          Anyone in Miagao can use it to report a fire, flood, landslide,
          accident or other emergency, and to read advisories from the office.
        </p>
      </header>

      <section aria-labelledby="about-how" className="flex flex-col gap-3">
        <h2 id="about-how" className="text-lg font-semibold">
          How reporting works
        </h2>
        <ol className="flex flex-col gap-4">
          {steps.map(({ title, body }, index) => (
            <li key={title} className="flex gap-3">
              <span
                aria-hidden
                className="flex size-7 shrink-0 items-center justify-center rounded-full bg-primary text-sm font-semibold text-primary-foreground"
              >
                {index + 1}
              </span>
              <div className="flex flex-col gap-0.5">
                <h3 className="font-medium">{title}</h3>
                <p className="text-muted-foreground">{body}</p>
              </div>
            </li>
          ))}
        </ol>
      </section>

      <section
        aria-labelledby="about-not"
        className="flex flex-col gap-2 rounded-xl border border-destructive/40 bg-destructive/5 p-4"
      >
        <h2
          id="about-not"
          className="flex items-center gap-2 text-lg font-semibold"
        >
          <TriangleAlert aria-hidden className="size-5 text-destructive" />
          In immediate danger? Call.
        </h2>
        <p>
          MIGO is not an emergency line. If you or someone else is in danger
          right now, call{' '}
          <a href={toTelHref('911')} className={link}>
            911
          </a>{' '}
          or one of the{' '}
          <Link to="/info/hotlines" className={link}>
            emergency hotlines
          </Link>
          .
        </p>
        <p>
          MIGO doesn't replace radio or calling the office. You can still reach
          MDRRMO at{' '}
          <a href={toTelHref(office.phones[0]!)} className={link}>
            {office.phones[0]}
          </a>
          .
        </p>
      </section>

      <section aria-labelledby="about-data" className="flex flex-col gap-2">
        <h2 id="about-data" className="text-lg font-semibold">
          Your data
        </h2>
        <p>
          MIGO keeps what you report, the messages you exchange with responders,
          and the contact details you choose to give. Only MDRRMO staff and the
          agencies a report is referred to can see them. Reports are official
          records, so they are kept, not deleted. Read the{' '}
          <Link to="/privacy" className={link}>
            privacy policy
          </Link>{' '}
          for details.
        </p>
      </section>

      <nav aria-label="Get help" className="flex flex-col gap-3">
        <a
          href={MESSENGER_URL}
          target="_blank"
          rel="noreferrer"
          className={cn(buttonVariants(), touchTarget)}
        >
          <MessageCircle data-icon="inline-start" />
          Report on Messenger
          <span className="sr-only">(opens Messenger)</span>
        </a>
        <Link
          to="/report"
          className={cn(buttonVariants({ variant: 'outline' }), touchTarget)}
        >
          <NotebookPen data-icon="inline-start" />
          Use the report form
        </Link>
        <Link
          to="/info/hotlines"
          className={cn(buttonVariants({ variant: 'outline' }), touchTarget)}
        >
          <PhoneCall data-icon="inline-start" />
          Emergency hotlines
        </Link>
      </nav>
    </article>
  );
}
