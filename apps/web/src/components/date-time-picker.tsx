import { format, isSameDay, startOfDay } from 'date-fns';
import { CalendarDays } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Calendar } from '@/components/ui/calendar';
import { Input } from '@/components/ui/input';
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@/components/ui/popover';

function localDateTimeValue(date: Date, time: string) {
  return `${format(date, 'yyyy-MM-dd')}T${time}`;
}

export function DateTimePicker({
  id,
  label,
  value,
  min,
  onChange,
}: {
  id: string;
  label: string;
  /** A local datetime string in the format used by `datetime-local`. */
  value: string;
  min?: string;
  onChange: (value: string) => void;
}) {
  const selected = value ? new Date(value) : undefined;
  const minDate = min ? new Date(min) : undefined;
  const selectedDay = selected
    ? new Date(selected.getFullYear(), selected.getMonth(), selected.getDate())
    : undefined;
  const minTime =
    selectedDay && minDate && isSameDay(selectedDay, minDate)
      ? format(minDate, 'HH:mm')
      : undefined;

  return (
    <div className="flex flex-col gap-2 sm:flex-row">
      <Popover>
        <PopoverTrigger
          render={
            <Button
              id={id}
              type="button"
              variant="outline"
              className="w-full justify-start text-left font-normal sm:flex-1"
              aria-label={`${label} date`}
            />
          }
        >
          <CalendarDays data-icon="inline-start" />
          {selected ? format(selected, 'PPP') : 'Choose a date'}
        </PopoverTrigger>
        <PopoverContent className="w-auto p-0" align="start">
          <Calendar
            mode="single"
            selected={selectedDay}
            defaultMonth={selectedDay ?? minDate}
            captionLayout="dropdown"
            disabled={minDate ? { before: startOfDay(minDate) } : undefined}
            onSelect={(day) => {
              if (!day) return;
              const time = selected
                ? format(selected, 'HH:mm')
                : minDate && isSameDay(day, minDate)
                  ? format(minDate, 'HH:mm')
                  : '12:00';
              const nextTime =
                minDate &&
                isSameDay(day, minDate) &&
                time < format(minDate, 'HH:mm')
                  ? format(minDate, 'HH:mm')
                  : time;
              onChange(localDateTimeValue(day, nextTime));
            }}
          />
        </PopoverContent>
      </Popover>
      <Input
        aria-label={`${label} time`}
        type="time"
        value={selected ? format(selected, 'HH:mm') : ''}
        min={minTime}
        disabled={!selectedDay}
        className="w-full sm:w-36"
        onChange={(event) => {
          if (selectedDay && event.target.value) {
            onChange(localDateTimeValue(selectedDay, event.target.value));
          }
        }}
      />
    </div>
  );
}
