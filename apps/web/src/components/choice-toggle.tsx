import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group';

/** One of a few choices, or none; picking the chosen one again clears it. */
export function ChoiceToggle<T extends string>({
  label,
  options,
  value,
  onChange,
  labelOf,
  id,
}: {
  label: string;
  options: readonly T[];
  value: T | null;
  onChange: (value: T | null) => void;
  labelOf: (option: T) => React.ReactNode;
  id?: string;
}) {
  return (
    <ToggleGroup
      id={id}
      aria-label={label}
      variant="outline"
      size="sm"
      value={value ? [value] : []}
      onValueChange={(next) => onChange((next[0] as T | undefined) ?? null)}
    >
      {options.map((option) => (
        <ToggleGroupItem key={option} value={option}>
          {labelOf(option)}
        </ToggleGroupItem>
      ))}
    </ToggleGroup>
  );
}
