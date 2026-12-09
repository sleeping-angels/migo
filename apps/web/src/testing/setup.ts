import { cleanup, configure } from '@testing-library/react';
import { afterEach, vi } from 'vitest';

// Unmount each test's page so queries don't match earlier renders, and drop
// fetch stubs so one test's responses never leak into the next.
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

// findBy* and waitFor give up after 1s by default, which a page rendering under
// a parallel run's load can exceed. The test timeout still bounds a real failure.
configure({ asyncUtilTimeout: 5000 });

// jsdom has no media queries; every query reads as not matching (a wide screen).
window.matchMedia ??= (query: string) =>
  ({
    matches: false,
    media: query,
    onchange: null,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    dispatchEvent: () => false,
  }) as MediaQueryList;

// Nor layout: resizable panels observe sizes that never change here.
// Takes the callback like the real one, so `new ResizeObserver(cb)` matches its signature.
globalThis.ResizeObserver ??= class {
  constructor(callback: ResizeObserverCallback) {
    void callback;
  }
  observe() {}
  unobserve() {}
  disconnect() {}
};

// Nor Web Animations: scroll areas wait on their scrollbars' animations.
Element.prototype.getAnimations ??= () => [];
