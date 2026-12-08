import { useSyncExternalStore } from 'react';
import type { z } from 'zod';

export type DeviceSetting<T> = {
  /** The saved value, or the fallback if none is saved or it no longer parses. */
  read: () => T;
  /** Saves `value` and tells every reader, in this tab and others. */
  write: (value: T) => void;
  /** The current value, re-rendering when it changes. */
  useValue: () => T;
};

/**
 * A preference saved in this browser's localStorage, not on the account, so
 * a shared office computer and a responder's own laptop can differ. Values
 * are checked against `schema` on read, so a stale or edited value falls back
 * instead of breaking the page; give each field a `.catch` fallback to keep
 * the valid parts of an older or edited value.
 */
export function createDeviceSetting<T>({
  key,
  schema,
  fallback,
}: {
  key: string;
  schema: z.ZodType<T>;
  fallback: T;
}): DeviceSetting<T> {
  const storageKey = `migo-${key}`;
  const listeners = new Set<() => void>();
  // Holds the value when storage won't save it, so a change lasts the visit.
  let unsaved: string | null = null;
  // useSyncExternalStore needs a stable snapshot, so parse once per change.
  let cached: { raw: string | null; value: T } | undefined;

  const readRaw = () => {
    if (unsaved !== null) return unsaved;
    try {
      return localStorage.getItem(storageKey);
    } catch {
      return null;
    }
  };

  const read = () => {
    const raw = readRaw();
    if (cached?.raw === raw) return cached.value;
    let value = fallback;
    if (raw !== null) {
      try {
        value = schema.parse(JSON.parse(raw));
      } catch {
        // Unreadable; keep the fallback.
      }
    }
    cached = { raw, value };
    return value;
  };

  const notify = () => listeners.forEach((listener) => listener());

  const write = (value: T) => {
    const raw = JSON.stringify(value);
    try {
      localStorage.setItem(storageKey, raw);
      unsaved = null;
    } catch {
      unsaved = raw;
    }
    notify();
  };

  const subscribe = (listener: () => void) => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === storageKey) listener();
    };
    listeners.add(listener);
    window.addEventListener('storage', onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener('storage', onStorage);
    };
  };

  return {
    read,
    write,
    useValue: () => useSyncExternalStore(subscribe, read),
  };
}
