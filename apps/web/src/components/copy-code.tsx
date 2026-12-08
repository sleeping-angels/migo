import { cn } from 'cn';
import { Check, Copy } from 'lucide-react';
import { useEffect, useState } from 'react';
import { toast } from 'sonner';

/**
 * A monospace chip that copies `value` when clicked, e.g. a report ID or a
 * tracking code. `children` is what's shown; it defaults to `value`.
 */
export function CopyCode({
  value,
  what,
  label,
  children,
  className,
}: {
  value: string;
  /** Names the value in the tooltip and toasts, e.g. "report ID". */
  what: string;
  /**
   * Spoken label; defaults to "Copy <what> <shown text>", so the accessible
   * name contains the visible text (WCAG 2.5.3).
   */
  label?: string;
  children?: React.ReactNode;
  className?: string;
}) {
  const [copied, setCopied] = useState(false);

  /* Show the check briefly, then go back to the copy icon. */
  useEffect(() => {
    if (!copied) return;
    const timer = setTimeout(() => setCopied(false), 1500);
    return () => clearTimeout(timer);
  }, [copied]);

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(true);
      toast.success(`${what[0]!.toUpperCase()}${what.slice(1)} copied`);
    } catch {
      toast.error(`Couldn't copy the ${what}.`);
    }
  }

  const Icon = copied ? Check : Copy;
  return (
    <button
      type="button"
      onClick={() => void copy()}
      title={`Copy ${what}`}
      aria-label={
        label ??
        `Copy ${what} ${typeof children === 'string' ? children : value}`
      }
      className={cn(
        'group/id inline-flex items-center gap-1 rounded-md bg-primary/10 px-1.5 py-0.5 font-mono text-xs font-medium text-primary transition-colors hover:bg-primary/15 focus-visible:ring-[3px] focus-visible:ring-ring/50 focus-visible:outline-none',
        className,
      )}
    >
      {children ?? value}
      <Icon
        aria-hidden
        className={cn(
          'size-3 shrink-0',
          !copied && 'opacity-50 group-hover/id:opacity-100',
        )}
      />
    </button>
  );
}
