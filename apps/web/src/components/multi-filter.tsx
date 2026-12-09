import type { ReactNode } from 'react';
import { cn } from 'cn';
import { Button } from '@/components/ui/button';
import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
  ComboboxTrigger,
} from '@/components/ui/combobox';

/** "Severity: All", "Severity: High", "Severity: 2 selected". */
function summary<T>(label: string, value: T[], optionLabel: (v: T) => string) {
  if (!value.length) return `${label}: All`;
  if (value.length === 1) return `${label}: ${optionLabel(value[0]!)}`;
  return `${label}: ${value.length} selected`;
}

/**
 * A multiselect filter: a button that opens a searchable, checkable list.
 * Options render through `renderOption`, so they can show the same badges and
 * icons as the reports they filter. An empty `value` means every option.
 */
export function MultiFilter<T extends string>({
  label,
  options,
  optionLabel,
  renderOption = optionLabel,
  value,
  onChange,
  size = 'default',
  className,
}: {
  label: string;
  options: readonly T[];
  optionLabel: (value: T) => string;
  renderOption?: (value: T) => ReactNode;
  value: T[];
  onChange: (value: T[]) => void;
  size?: 'sm' | 'default';
  className?: string;
}) {
  return (
    <Combobox
      multiple
      items={options}
      itemToStringLabel={optionLabel}
      value={value}
      onValueChange={onChange}
    >
      <ComboboxTrigger
        aria-label={label}
        render={
          <Button
            variant="outline"
            size={size}
            className={cn('font-normal', className)}
          />
        }
      >
        {summary(label, value, optionLabel)}
      </ComboboxTrigger>
      <ComboboxContent className="min-w-48">
        <ComboboxInput
          showTrigger={false}
          placeholder={`Search ${label.toLowerCase()}`}
        />
        <ComboboxEmpty>No matches</ComboboxEmpty>
        <ComboboxList>
          {(option: T) => (
            <ComboboxItem key={option} value={option}>
              {renderOption(option)}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
