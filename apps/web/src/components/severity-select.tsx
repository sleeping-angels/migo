import { type SeverityLevel, severityLevelSchema } from '@repo/shared';
import { cn } from 'cn';
import { SeverityBadge } from '@/components/report-badges';
import {
  Select,
  SelectContent,
  SelectGroup,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';

/** Most severe first, as the filters list them. */
const SEVERITIES = severityLevelSchema.options.toReversed();

/** One severity as its badge, or None. */
export function SeveritySelect({
  value,
  onChange,
  disabled,
  className,
  'aria-label': ariaLabel,
}: {
  value: SeverityLevel | null;
  onChange: (value: SeverityLevel | null) => void;
  disabled?: boolean;
  className?: string;
  'aria-label'?: string;
}) {
  return (
    <Select value={value} disabled={disabled} onValueChange={onChange}>
      <SelectTrigger
        aria-label={ariaLabel}
        size="sm"
        // Borderless, so the badge reads as the value, not a field around it.
        className={cn(
          'border-none bg-transparent shadow-none dark:bg-transparent',
          className,
        )}
      >
        <SelectValue>
          {value ? <SeverityBadge severity={value} /> : 'None'}
        </SelectValue>
      </SelectTrigger>
      <SelectContent>
        <SelectGroup>
          <SelectItem value={null}>None</SelectItem>
          {SEVERITIES.map((level) => (
            <SelectItem key={level} value={level}>
              <SeverityBadge severity={level} />
            </SelectItem>
          ))}
        </SelectGroup>
      </SelectContent>
    </Select>
  );
}
