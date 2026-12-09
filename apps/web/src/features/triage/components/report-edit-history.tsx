import {
  ANYONE_HURT_LABELS,
  formatAgeRange,
  type ReportEdit,
  SEX_LABELS,
} from '@repo/shared';
import { formatTime, label } from '@/lib/format';
import { ScrollArea } from '@/components/ui/scroll-area';

/** What each edited field is called in the history. */
const FIELD_LABELS: Record<string, string> = {
  status: 'Status',
  incidentTypeId: 'Incident type',
  severity: 'Severity',
  severityEstimated: 'Severity',
  barangayId: 'Barangay',
  locationText: 'Location',
  location: 'Map pin',
  incidentAt: 'Incident time',
  anyoneHurt: 'Anyone hurt',
  isProxy: 'Reported for someone else',
  victim: 'Victim',
};

/** A victim value as one line: "Male, 45, Leg wound". */
function formatVictim(value: Record<string, unknown>) {
  const sex = value.sex as keyof typeof SEX_LABELS | null;
  return (
    [
      sex && SEX_LABELS[sex],
      formatAgeRange(
        value.ageMin as number | null,
        value.ageMax as number | null,
      ),
      value.medicalCondition as string | null,
    ]
      .filter(Boolean)
      .join(', ') || 'No details'
  );
}

/** One stored value in words; null is "Not given". */
function formatValue(field: string, value: ReportEdit['oldValue']): string {
  if (value === null) return 'Not given';
  if (
    field === 'victim' &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    return formatVictim(value);
  }
  if (
    field === 'location' &&
    typeof value === 'object' &&
    !Array.isArray(value)
  ) {
    return `${Number(value.lat).toFixed(5)}, ${Number(value.lng).toFixed(5)}`;
  }
  if (field === 'incidentAt' && typeof value === 'string') {
    return formatTime(new Date(value));
  }
  if (field === 'anyoneHurt' && typeof value === 'string') {
    return (
      ANYONE_HURT_LABELS[value as keyof typeof ANYONE_HURT_LABELS] ?? value
    );
  }
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  // Status and severity are enum values; incident type and barangay arrive as names.
  return field === 'status' || field === 'severity'
    ? label(String(value))
    : String(value);
}

/** The change in words; a victim edit with nothing on one side was an add or a removal. */
function describe(edit: ReportEdit) {
  if (edit.field === 'severityEstimated') {
    return edit.newValue
      ? "Back to MIGO's estimate"
      : "Confirmed MIGO's estimate";
  }
  if (edit.field === 'victim' && edit.oldValue === null) {
    return `Added: ${formatValue('victim', edit.newValue)}`;
  }
  if (edit.field === 'victim' && edit.newValue === null) {
    return `Removed: ${formatValue('victim', edit.oldValue)}`;
  }
  return `${formatValue(edit.field, edit.oldValue)} → ${formatValue(edit.field, edit.newValue)}`;
}

/**
 * Every correction and status change, newest first, with who made it and
 * when. An edit without a responder is the resident's, from chat.
 */
export function ReportEditHistory({ edits }: { edits: ReportEdit[] }) {
  if (!edits.length) {
    return <p className="px-4 text-sm text-muted-foreground">No edits yet</p>;
  }
  return (
    <ScrollArea className="min-h-0 flex-1">
      <ol className="flex flex-col gap-4 px-4 pb-4">
        {edits.map((edit) => (
          <li key={edit.id} className="flex flex-col gap-0.5 text-sm">
            <span className="font-medium">
              {FIELD_LABELS[edit.field] ?? label(edit.field)}
            </span>
            <span className="break-words">{describe(edit)}</span>
            <span className="text-xs text-muted-foreground">
              {edit.responder?.name ?? 'Resident'} · {formatTime(edit.editedAt)}
            </span>
          </li>
        ))}
      </ol>
    </ScrollArea>
  );
}
