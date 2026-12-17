import { renderHook, waitFor } from '@testing-library/react';

import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';

import { usePostQuantumOptInAvailability } from './usePostQuantumOptInAvailability';

vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/account/userSettings/hooks', () => ({ useUserSettings: vi.fn() }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: vi.fn() }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({ useDispatch: vi.fn() }));
vi.mock('@proton/account/delegatedAccess/accountKeyChangeBlocking', () => ({
    getHasAccountKeyChangeBlockingDelegatedAccess: vi.fn(),
}));

describe('usePostQuantumOptInAvailability', () => {
    const api = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        api.mockResolvedValue({ Sessions: [{ PgpV6Capable: true }] });
        vi.mocked(useApi).mockReturnValue(api);
        vi.mocked(useDispatch).mockReturnValue(vi.fn().mockResolvedValue(false));
        vi.mocked(useUser).mockReturnValue([{ isSelf: true, isPrivate: true }] as any);
        vi.mocked(useUserSettings).mockReturnValue([{ Flags: { SupportPgpV6Keys: 0 } }] as any);
    });

    it('lets the user opt in once the checks pass', async () => {
        const { result } = renderHook(() => usePostQuantumOptInAvailability());

        await waitFor(() => expect(result.current.canOptIn).toBe(true));
    });

    it('does not let the user opt in again, nor send the checks, once opted in', () => {
        vi.mocked(useUserSettings).mockReturnValue([{ Flags: { SupportPgpV6Keys: 1 } }] as any);

        const { result } = renderHook(() => usePostQuantumOptInAvailability());

        expect(result.current.canOptIn).toBe(false);
        expect(api).not.toHaveBeenCalled();
    });

    it.each([
        ['a session without self scope', { isSelf: false, isPrivate: true }],
        ['a non-private account', { isSelf: true, isPrivate: false }],
    ])('does not let %s opt in, nor send the checks', (_, user) => {
        vi.mocked(useUser).mockReturnValue([user] as any);

        const { result } = renderHook(() => usePostQuantumOptInAvailability());

        expect(result.current).toEqual({ loading: false, canOptIn: false });
        expect(api).not.toHaveBeenCalled();
    });
});
