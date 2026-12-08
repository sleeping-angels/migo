import {
  type AnyoneHurt,
  type SeverityLevel,
  severityLevelSchema,
} from '@repo/shared';

/**
 * Victim conditions, as chat offers them, that make a report critical.
 * Matched ignoring case; anything typed instead counts only as someone hurt.
 */
export const CRITICAL_CONDITIONS = ['Unconscious', "Can't breathe"];

/** The more severe of the two; null only when both are. */
export function higherSeverity(
  a: SeverityLevel | null | undefined,
  b: SeverityLevel | null | undefined,
): SeverityLevel | null {
  if (!a) return b ?? null;
  if (!b) return a;
  const order = severityLevelSchema.options;
  return order.indexOf(a) >= order.indexOf(b) ? a : b;
}

/** What a report's answers say about its severity. */
export interface SeveritySignals {
  /** The incident type's `defaultSeverity`. */
  typeDefault: SeverityLevel | null;
  anyoneHurt: AnyoneHurt | null;
  /** The medical conditions of the report's victims. */
  conditions: (string | null)[];
}

/**
 * The least severity a resident's answers call for: the type's default,
 * at least `high` once someone is hurt, and `critical` for a victim in a
 * {@link CRITICAL_CONDITIONS} condition. Null when nothing sets one.
 */
export function severityFloor({
  typeDefault,
  anyoneHurt,
  conditions,
}: SeveritySignals): SeverityLevel | null {
  const critical = conditions.some((condition) =>
    CRITICAL_CONDITIONS.some(
      (c) => c.toLowerCase() === condition?.trim().toLowerCase(),
    ),
  );
  if (critical) return 'critical';
  const hurt = anyoneHurt === 'yes' || conditions.length > 0;
  return higherSeverity(typeDefault, hurt ? 'high' : null);
}
