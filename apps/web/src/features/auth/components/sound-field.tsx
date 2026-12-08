import { Volume2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Field,
  FieldContent,
  FieldDescription,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@/components/ui/field';
import { Slider } from '@/components/ui/slider';
import { Switch } from '@/components/ui/switch';
import {
  previewSound,
  SOUNDS,
  type SoundName,
  soundSettings,
} from '@/lib/sound';

const soundNames = Object.keys(SOUNDS) as SoundName[];

/**
 * Turns sounds on and off, all at once or one by one, and sets their volume.
 * Lists every sound in the catalog, so a new one shows up here by itself.
 * Saved on this device, like the theme.
 */
export function SoundField() {
  const settings = soundSettings.useValue();
  const update = (change: Partial<typeof settings>) =>
    soundSettings.write({ ...settings, ...change });

  const setSoundOn = (name: SoundName, on: boolean) =>
    update({
      muted: on
        ? settings.muted.filter((muted) => muted !== name)
        : [...settings.muted, name],
    });

  return (
    <FieldSet>
      <FieldLegend variant="label">Sounds</FieldLegend>
      <FieldDescription>
        Alerts you when you aren't watching the feed. Saved on this device only.
      </FieldDescription>
      <Field orientation="horizontal">
        <Switch
          id="sounds-enabled"
          checked={settings.enabled}
          onCheckedChange={(enabled) => update({ enabled })}
        />
        <FieldLabel htmlFor="sounds-enabled" className="font-normal">
          Play sounds
        </FieldLabel>
      </Field>
      <Field data-disabled={!settings.enabled}>
        <FieldLabel id="sounds-volume">Volume</FieldLabel>
        <Slider
          aria-labelledby="sounds-volume"
          min={0}
          max={100}
          step={5}
          value={[Math.round(settings.volume * 100)]}
          disabled={!settings.enabled}
          onValueChange={(value) =>
            update({ volume: (Array.isArray(value) ? value[0]! : value) / 100 })
          }
        />
      </Field>
      {soundNames.map((name) => {
        const { label, description } = SOUNDS[name];
        const id = `sound-${name}`;
        return (
          <Field
            key={name}
            orientation="horizontal"
            data-disabled={!settings.enabled}
          >
            <Switch
              id={id}
              checked={!settings.muted.includes(name)}
              disabled={!settings.enabled}
              onCheckedChange={(on) => setSoundOn(name, on)}
            />
            <FieldContent>
              <FieldLabel htmlFor={id} className="font-normal">
                {label}
              </FieldLabel>
              <FieldDescription>{description}</FieldDescription>
            </FieldContent>
            <Button
              type="button"
              variant="ghost"
              size="icon"
              aria-label={`Play ${label.toLowerCase()} sound`}
              onClick={() => previewSound(name)}
            >
              <Volume2 />
            </Button>
          </Field>
        );
      })}
    </FieldSet>
  );
}
