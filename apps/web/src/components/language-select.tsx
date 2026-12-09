import { type Language, languageSchema } from '@repo/shared';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { LANGUAGE_LABELS } from '@/lib/format';

/** One of the languages MIGO answers in. */
export function LanguageSelect({
  id,
  value,
  onChange,
  invalid,
}: {
  id?: string;
  value: Language;
  onChange: (value: Language) => void;
  invalid?: boolean;
}) {
  return (
    <Select
      value={value}
      onValueChange={(next: Language | null) => next && onChange(next)}
    >
      <SelectTrigger id={id} aria-invalid={invalid} className="w-full">
        <SelectValue>{LANGUAGE_LABELS[value]}</SelectValue>
      </SelectTrigger>
      <SelectContent>
        {languageSchema.options.map((language) => (
          <SelectItem key={language} value={language}>
            {LANGUAGE_LABELS[language]}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}
