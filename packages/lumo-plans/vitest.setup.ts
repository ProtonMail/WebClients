import '@proton/vitest-config/setup';
import { cleanup } from '@testing-library/react';
import { afterEach } from 'vitest';

afterEach(cleanup);

if (typeof document !== 'undefined') {
    // A <dialog> without `open` is hidden and nothing in it is reachable by role. The plan modal renders one and shows
    // it with the `dialog { display: block }` of the CSS reset, which tests do not load.
    const style = document.createElement('style');
    style.textContent = 'dialog { display: block; }';
    document.head.append(style);
}

Object.defineProperty(globalThis, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (media: string) => ({
        matches: false,
        media,
        addEventListener: () => {},
        removeEventListener: () => {},
    }),
});
