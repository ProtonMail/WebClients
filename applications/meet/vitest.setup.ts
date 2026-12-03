import { vi } from 'vitest';

import '@proton/unleash/testing/mockUnleash';

// `*.test.ts` files run in node, `*.test.tsx` in happy-dom (see the projects in vitest.config.ts), so nothing below
// may touch the DOM unconditionally. The DOM only setup is loaded when there is a window.
if (typeof window !== 'undefined') {
    await import('@proton/vitest-config/setup');
    await import('@proton/components/testing/mockFlagSvg');
    // @ts-expect-error side-effect-only module without exports
    await import('@proton/components/testing/mockMatchMedia');

    // @ts-ignore
    global.IS_REACT_ACT_ENVIRONMENT = true;

    window.ResizeObserver = class {
        observe = vi.fn();
        unobserve = vi.fn();
        disconnect = vi.fn();
    };
}

// Do not start crypto worker pool, let the single tests setup/mock the CryptoProxy as needed
vi.mock('@proton/shared/lib/helpers/setupCryptoWorker', () => ({
    __esModule: true,
    loadCryptoWorker: vi.fn(),
}));

// Globally mocked @proton/components modules
vi.mock('@proton/components/hooks/useEventManager', () => {
    const subscribe = vi.fn();
    const call = vi.fn();
    const stop = vi.fn();
    const start = vi.fn();

    const result = () => {
        return { subscribe, call, stop, start };
    };

    result.subscribe = subscribe;
    result.call = call;
    result.stop = stop;
    result.start = start;

    return { default: result };
});

if (typeof window !== 'undefined') {
    // @ts-ignore
    global.MutationObserver = class {
        disconnect() {}
        observe() {}
        takeRecords() {
            return [];
        }
    };

    // Silence JDOM warnings triggered by emoji-mart
    // @ts-ignore
    HTMLCanvasElement.prototype.getContext = vi.fn();
}

// Mock backdrop container because it's always rendered, and it's rendered in a portal which causes issues with the hook renderer
vi.mock('@proton/components/components/modalTwo/BackdropContainer', () => ({
    __esModule: true,
    default: () => null,
}));

vi.mock('@proton/components/components/input/TelInput', () => ({
    __esModule: true,
    default: () => null,
}));
