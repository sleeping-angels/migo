import { describe, expect, it } from 'vitest';
import { CHAT_FLOW } from './chat-flow.js';

describe('CHAT_FLOW', () => {
  const ids = CHAT_FLOW.steps.map((step) => step.id);

  it('connects only steps it defines', () => {
    for (const { from, to } of CHAT_FLOW.transitions) {
      expect(ids).toContain(from);
      expect(ids).toContain(to);
    }
  });

  it('reaches every step from the start', () => {
    const start = CHAT_FLOW.steps.filter((step) => step.kind === 'start');
    expect(start).toHaveLength(1);
    const reached = new Set([start[0]!.id]);
    for (let grew = true; grew;) {
      grew = false;
      for (const { from, to } of CHAT_FLOW.transitions) {
        if (reached.has(from) && !reached.has(to)) {
          reached.add(to);
          grew = true;
        }
      }
    }
    expect([...reached].sort()).toEqual([...ids].sort());
  });

  it('leads somewhere from every step but an end', () => {
    for (const step of CHAT_FLOW.steps) {
      if (step.kind === 'end') continue;
      expect(CHAT_FLOW.transitions.some((t) => t.from === step.id)).toBe(true);
    }
  });
});
