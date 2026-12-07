import { act, renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';
import { createDeviceSetting } from './device-setting';

const schema = z.object({
  on: z.boolean().catch(true),
  level: z.number().min(0).catch(1),
});

/** A setting as a page load would create it. */
const load = () =>
  createDeviceSetting({ key: 'test', schema, fallback: schema.parse({}) });

describe('createDeviceSetting', () => {
  beforeEach(() => localStorage.clear());

  it('reads the fallback until something is saved', () => {
    expect(load().read()).toEqual({ on: true, level: 1 });
  });

  it('keeps a saved value after a reload', () => {
    load().write({ on: false, level: 3 });
    expect(load().read()).toEqual({ on: false, level: 3 });
  });

  it('falls back when the saved value no longer parses', () => {
    localStorage.setItem('migo-test', 'not json');
    expect(load().read()).toEqual({ on: true, level: 1 });
  });

  it('keeps the valid parts of an older shape', () => {
    localStorage.setItem('migo-test', JSON.stringify({ on: false }));
    expect(load().read()).toEqual({ on: false, level: 1 });
  });

  it('keeps the valid fields when one is out of range', () => {
    localStorage.setItem('migo-test', JSON.stringify({ on: false, level: -1 }));
    expect(load().read()).toEqual({ on: false, level: 1 });
  });

  it("keeps a change for the visit when storage won't save it", () => {
    const setting = load();
    vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => {
      throw new DOMException('Quota exceeded', 'QuotaExceededError');
    });
    setting.write({ on: false, level: 2 });
    expect(setting.read()).toEqual({ on: false, level: 2 });
  });

  it('updates readers when it changes', () => {
    const setting = load();
    const { result } = renderHook(() => setting.useValue());

    act(() => setting.write({ on: false, level: 2 }));

    expect(result.current).toEqual({ on: false, level: 2 });
  });
});
