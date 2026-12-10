import { cleanup } from '@testing-library/react';
import { afterEach, vi } from 'vitest';
import type * as Zustand from 'zustand';
import type { StateCreator } from 'zustand';

import './vitest.browser.scss';

// Same as the shared mockFlagSvg (`require.context` is webpack only), without the Vitest globals.
// No Unleash mock: without a FlagProvider every flag is off.
vi.mock('@proton/components/components/country/flag', () => ({ getFlagSvg: (flag: string) => flag }));
vi.mock('@proton/components/components/v2/phone/flagSvgs', () => ({ getFlagSvg: (flag: string) => flag }));

// The shared test helpers (`renderWithProviders`, `@proton/test-api`) call `jest.fn()` on import.
Object.assign(globalThis, { jest: vi });

// Same as vitest.setup.ts: the SDK and Unleash log on every render.
vi.spyOn(console, 'debug').mockImplementation(() => {});
vi.spyOn(console, 'warn').mockImplementation(() => {});
vi.spyOn(console, 'error').mockImplementation(() => {});

// As __mocks__/zustand.ts in applications/drive: every store is rebuilt from its creator after each test, as on a
// fresh page. Rebuilt, not restored: some stores mutate a Set or Map in place.
const { storeResetFns } = vi.hoisted(() => ({ storeResetFns: new Set<() => void>() }));
vi.mock('zustand', async (importOriginal) => {
    const zustand = await importOriginal<typeof Zustand>();
    const createWithReset = <T>(stateCreator: StateCreator<T>) => {
        const store = zustand.create(stateCreator);
        storeResetFns.add(() => store.setState(stateCreator(store.setState, store.getState, store), true));
        return store;
    };
    return {
        ...zustand,
        // `create(stateCreator)` and the curried `create<T>()(stateCreator)`.
        create: <T>(stateCreator?: StateCreator<T>) => (stateCreator ? createWithReset(stateCreator) : createWithReset),
    };
});

// Testing Library only cleans up on its own with the test globals on.
afterEach(() => {
    cleanup();
    storeResetFns.forEach((reset) => reset());
});
