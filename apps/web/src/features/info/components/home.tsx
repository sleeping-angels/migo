import { Link, type LinkProps } from '@tanstack/react-router';
import { cn } from 'cn';
import {
  Building2,
  ChevronRight,
  CircleHelp,
  Info,
  Megaphone,
  MessageCircle,
  NotebookPen,
  PhoneCall,
  type LucideIcon,
} from 'lucide-react';
import { buttonVariants } from '@/components/ui/button';
import { LatestAdvisory } from '@/features/broadcasts';
import { TrackReportForm } from '@/features/feedback';
import { MESSENGER_URL } from '@/lib/env';

/** Tall enough for a thumb tap (44px+), even in a hurry. */
const touchTarget = 'h-11 px-4 text-base';

const pages: { to: LinkProps['to']; icon: LucideIcon; title: string }[] = [
  { to: '/advisories', icon: Megaphone, title: 'Advisories' },
  { to: '/info/hotlines', icon: PhoneCall, title: 'Emergency hotlines' },
  { to: '/info', icon: Building2, title: 'About MDRRMO Miagao' },
  { to: '/faq', icon: CircleHelp, title: 'FAQ' },
  { to: '/about', icon: Info, title: 'About MIGO' },
];

export function Home() {
  return (
    <div className="flex flex-col gap-8">
      <section aria-labelledby="home-title" className="flex flex-col gap-5">
        <div className="flex flex-col gap-2">
          <h1
            id="home-title"
            className="text-3xl font-bold tracking-tight text-balance"
          >
            Report to MDRRMO Miagao
          </h1>
          <p className="max-w-prose text-pretty text-muted-foreground">
            Message us on Messenger or use the form. You get a link to track
            your report.
          </p>
        </div>
        <div className="flex flex-col gap-3 sm:flex-row">
          <a
            href={MESSENGER_URL}
            target="_blank"
            rel="noreferrer"
            className={cn(buttonVariants(), touchTarget, 'sm:flex-1')}
          >
            <MessageCircle data-icon="inline-start" />
            Report on Messenger
            <span className="sr-only">(opens Messenger)</span>
          </a>
          <Link
            to="/report"
            className={cn(
              buttonVariants({ variant: 'outline' }),
              touchTarget,
              'sm:flex-1',
            )}
          >
            <NotebookPen data-icon="inline-start" />
            Use the report form
          </Link>
        </div>
      </section>

      <section
        aria-labelledby="home-track"
        className="flex flex-col gap-3 rounded-xl border bg-card p-4 sm:p-5"
      >
        <div className="flex flex-col gap-1">
          <h2 id="home-track" className="text-lg font-semibold">
            Already reported?
          </h2>
          <p className="text-sm text-muted-foreground">
            Open the status link we sent you, or enter your tracking code.
          </p>
        </div>
        <TrackReportForm />
      </section>

      <LatestAdvisory />

      <nav aria-label="More from MDRRMO Miagao">
        <ul className="flex flex-col gap-3">
          {pages.map(({ to, icon: Icon, title }) => (
            <li key={title}>
              <Link
                to={to}
                className="group flex min-h-14 items-center gap-3 rounded-xl border bg-card px-4 py-3 font-medium transition-colors outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <Icon aria-hidden className="size-5 text-muted-foreground" />
                <span className="flex-1">{title}</span>
                <ChevronRight
                  aria-hidden
                  className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5"
                />
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
