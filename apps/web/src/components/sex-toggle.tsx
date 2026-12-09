import { type Sex, sexSchema } from '@repo/shared';
import { ChoiceToggle } from '@/components/choice-toggle';
import { SexLabel } from '@/components/sex-label';

/** Male or female, or unknown when neither is pressed. */
export function SexToggle({
  label,
  value,
  onChange,
  id,
}: {
  label: string;
  value: Sex | null;
  onChange: (value: Sex | null) => void;
  id?: string;
}) {
  return (
    <ChoiceToggle
      id={id}
      label={label}
      options={sexSchema.options}
      value={value}
      onChange={onChange}
      labelOf={(sex) => <SexLabel sex={sex} />}
    />
  );
}
