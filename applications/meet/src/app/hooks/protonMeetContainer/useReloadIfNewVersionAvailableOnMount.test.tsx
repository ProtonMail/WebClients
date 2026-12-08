import { renderHook } from '@testing-library/react';

import { useReloadIfNewVersionAvailableOnMount } from './useReloadIfNewVersionAvailableOnMount';

const mocks = vi.hoisted(() => ({
    reloadIfNewVersionAvailable: vi.fn(),
    config: { COMMIT: 'running-commit' },
    store: { getState: vi.fn() },
    enabledFlags: new Set<string>(),
}));

vi.mock('../../utils/reloadIfNewVersionAvailable', () => ({
    reloadIfNewVersionAvailable: mocks.reloadIfNewVersionAvailable,
}));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => mocks.config }));
vi.mock('@proton/meet/store/hooks', () => ({ useMeetStore: () => mocks.store }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: (name: string) => mocks.enabledFlags.has(name) }));

beforeEach(() => {
    vi.clearAllMocks();
    mocks.enabledFlags.clear();
});

describe('useReloadIfNewVersionAvailableOnMount', () => {
    it('checks the version once when it mounts', () => {
        mocks.enabledFlags.add('MeetVersionCheckBeforeJoin');

        const page = renderHook(() => useReloadIfNewVersionAvailableOnMount());
        page.rerender();

        expect(mocks.reloadIfNewVersionAvailable).toHaveBeenCalledExactlyOnceWith({
            config: mocks.config,
            getState: mocks.store.getState,
        });
    });

    it('does not check the version while the flag is off', () => {
        renderHook(() => useReloadIfNewVersionAvailableOnMount());

        expect(mocks.reloadIfNewVersionAvailable).not.toHaveBeenCalled();
    });
});
