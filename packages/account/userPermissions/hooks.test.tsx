import type { ReactNode } from 'react';
import { Provider } from 'react-redux';

import { act, renderHook } from '@testing-library/react';

import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { UserPermission } from '@proton/shared/lib/interfaces/UserPermission';
import { buildUser } from '@proton/shared/testing/buildUser';

import { TestStoreProvider } from '../testing/TestStoreProvider';
import { getModelState } from '../testing/getModelState';
import { getServerEvent } from '../tests/getServerEvent';
import { userReducer } from '../user';
import { useCanUpdateBilling } from './hooks';
import { userPermissionsReducer, userPermissionsThunk } from './index';

interface SetupOptions {
    api?: ReturnType<typeof vi.fn>;
    user?: UserModel;
    failed?: boolean;
    autoFetch?: boolean;
}

const setup = ({
    api = vi.fn(),
    user = buildUser({ Role: USER_ROLES.ADMIN_ROLE }),
    failed = false,
    autoFetch = false,
}: SetupOptions = {}) => {
    const initial = { ...userPermissionsReducer.userPermissions(undefined, { type: 'init' }) };
    const { store } = getTestStore({
        reducer: { ...userReducer, ...userPermissionsReducer },
        preloadedState: {
            user: getModelState(user),
            userPermissions: failed ? { ...initial, error: { message: 'User unavailable' } } : initial,
        },
        extraThunkArguments: { api } as unknown as ProtonThunkArguments,
    });
    const hook = renderHook(() => useCanUpdateBilling(), {
        wrapper: ({ children }: { children: ReactNode }) => {
            if (autoFetch) {
                return <TestStoreProvider store={store}>{children}</TestStoreProvider>;
            }
            return (
                <Provider context={ProtonStoreContext} store={store}>
                    {children}
                </Provider>
            );
        },
    });
    return { ...hook, store };
};

it.each([
    { grants: ['payment.billing.update'], allowed: true },
    { grants: ['account.user.read'], allowed: false },
    { grants: [], allowed: true },
])('waits for the initial permissions before deciding billing access for $grants', async ({ grants, allowed }) => {
    const { result, store } = setup({ api: vi.fn().mockResolvedValue({ Roles: [], Permissions: grants }) });
    expect(result.current).toEqual([false, true]);
    await act(async () => {
        await store.dispatch(userPermissionsThunk());
    });
    expect(result.current).toEqual([allowed, false]);
});

it('keeps billing available to a self-admin when the permissions endpoint fails', async () => {
    const { result, store } = setup({ api: vi.fn().mockRejectedValue(new Error('offline')) });
    expect(result.current).toEqual([false, true]);
    await act(async () => {
        await store.dispatch(userPermissionsThunk());
    });
    expect(result.current).toEqual([true, false]);
});

it('allows free users without waiting for permissions', () => {
    const { result } = setup({ user: buildUser({ Role: USER_ROLES.FREE_ROLE, isAdmin: false, Subscribed: 0 }) });
    expect(result.current).toEqual([true, false]);
});

it('stops loading without granting access when the model fails before resolving permissions', () => {
    const { result } = setup({ failed: true });
    expect(result.current).toEqual([false, false]);
});

it('drops cached billing access immediately when an admin becomes a member', async () => {
    const api = vi
        .fn()
        .mockResolvedValueOnce({ Roles: [], Permissions: ['payment.billing.update'] })
        .mockResolvedValue({ Roles: [], Permissions: ['account.user.read'] });
    const { result, store } = setup({ api });
    await act(async () => {
        await store.dispatch(userPermissionsThunk());
    });
    expect(result.current).toEqual([true, false]);

    const member = buildUser({ Role: USER_ROLES.MEMBER_ROLE, isAdmin: false, isMember: true, canPay: false });
    act(() => {
        store.dispatch(getServerEvent({ User: member }));
    });
    expect(result.current).toEqual([false, true]);

    await act(async () => {
        await store.dispatch(userPermissionsThunk());
    });
    expect(result.current).toEqual([false, false]);
});

it('makes one permissions request and settles billing as denied after an in-flight demotion', async () => {
    const adminPermissions = Promise.withResolvers<UserPermission>();
    const api = vi.fn().mockReturnValue(adminPermissions.promise);
    const member = buildUser({ Role: USER_ROLES.MEMBER_ROLE, isAdmin: false, isMember: true, canPay: false });

    vi.stubGlobal('requestIdleCallback', undefined);
    vi.useFakeTimers();
    const { result, store, unmount } = setup({ api, autoFetch: true });

    try {
        await act(async () => {
            await vi.runOnlyPendingTimersAsync();
        });
        expect(api).toHaveBeenCalledTimes(1);
        const request = store.dispatch(userPermissionsThunk());

        await act(async () => {
            store.dispatch(getServerEvent({ User: member }));
            await vi.runOnlyPendingTimersAsync();
        });
        expect(api).toHaveBeenCalledTimes(1);
        expect(result.current).toEqual([false, true]);

        await act(async () => {
            adminPermissions.resolve({
                Roles: [],
                Permissions: ['payment.billing.update'],
                ShowAdminRolesUI: false,
            });
            await expect(request).resolves.toMatchObject({
                role: USER_ROLES.ADMIN_ROLE,
                permissions: { 'payment.billing.update': true },
            });
        });
        await act(async () => {
            await vi.runOnlyPendingTimersAsync();
        });
        expect(api).toHaveBeenCalledTimes(1);
        expect(store.getState().userPermissions.error).toBeUndefined();
        expect(result.current).toEqual([false, false]);
    } finally {
        unmount();
        vi.useRealTimers();
        vi.unstubAllGlobals();
    }
});
