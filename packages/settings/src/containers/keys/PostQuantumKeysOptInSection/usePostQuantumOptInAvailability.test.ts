import { renderHook, waitFor } from '@testing-library/react';

import { useUser } from '@proton/account/user/hooks';
import { useUserSettings } from '@proton/account/userSettings/hooks';
import { useApi } from '@proton/app-context/useApi';
import { PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { getIsNonPrivateVisionaryAdmin, usePostQuantumOptInAvailability } from './usePostQuantumOptInAvailability';

vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/account/userSettings/hooks', () => ({ useUserSettings: vi.fn() }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: vi.fn() }));
vi.mock('@proton/redux-shared-store/sharedProvider', () => ({ useDispatch: vi.fn() }));
vi.mock('@proton/account/delegatedAccess/accountKeyChangeBlocking', () => ({
    getHasAccountKeyChangeBlockingDelegatedAccess: vi.fn(),
}));
vi.mock('@proton/account/allSubscriptions', () => ({ allSubscriptionsThunk: () => 'allSubscriptions' }));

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

    it('does not let the user opt in while a session cannot use post-quantum keys, and says why', async () => {
        api.mockResolvedValue({ Sessions: [{ PgpV6Capable: true }, { PgpV6Capable: false }] });

        const { result } = renderHook(() => usePostQuantumOptInAvailability());

        await waitFor(() => expect(result.current.incompatibilityReason).toBe('outdatedSession'));
        expect(result.current.canOptIn).toBe(false);
    });

    it('does not let the user opt in while a delegated access would break, and says why', async () => {
        vi.mocked(useDispatch).mockReturnValue(vi.fn().mockResolvedValue(true));

        const { result } = renderHook(() => usePostQuantumOptInAvailability());

        await waitFor(() => expect(result.current.incompatibilityReason).toBe('delegatedAccess'));
        expect(result.current.canOptIn).toBe(false);
    });

    it('tells a non-private Visionary admin why they cannot opt in, without the other checks', async () => {
        vi.mocked(useUser).mockReturnValue([{ isSelf: true, isPrivate: false, isAdmin: true }] as any);
        const subscriptions = [{ Plans: [{ Name: PLANS.MAIL }] }, { Plans: [{ Name: PLANS.VISIONARY }] }];
        vi.mocked(useDispatch).mockReturnValue(
            vi.fn(async (action) => (action === 'allSubscriptions' ? subscriptions : false)) as any
        );

        const { result } = renderHook(() => usePostQuantumOptInAvailability());

        await waitFor(() => expect(result.current.incompatibilityReason).toBe('nonPrivateVisionaryAdmin'));
        expect(result.current.canOptIn).toBe(false);
        expect(api).not.toHaveBeenCalled();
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

        expect(result.current).toEqual({ loading: false, incompatibilityReason: 'unknown', canOptIn: false });
        expect(api).not.toHaveBeenCalled();
    });
});

describe('getIsNonPrivateVisionaryAdmin', () => {
    const subscription = (Name: PLANS) => ({ Plans: [{ Name }] }) as Subscription;
    // Visionary isn't the first subscription, so every subscription must be checked
    const withVisionary = [subscription(PLANS.MAIL), subscription(PLANS.VISIONARY)];

    it('is a non-private admin with Visionary in any of the subscriptions', () => {
        expect(getIsNonPrivateVisionaryAdmin({ isAdmin: true, isPrivate: false } as UserModel, withVisionary)).toBe(
            true
        );
    });

    it.each([
        ['a private admin', { isAdmin: true, isPrivate: true }, withVisionary],
        ['a non-private member', { isAdmin: false, isPrivate: false }, withVisionary],
        [
            'a non-private admin without Visionary',
            { isAdmin: true, isPrivate: false },
            [subscription(PLANS.BUNDLE_PRO)],
        ],
    ])('is not %s', (_, user, subscriptions) => {
        expect(getIsNonPrivateVisionaryAdmin(user as UserModel, subscriptions)).toBe(false);
    });
});
