import { renderHook } from '@testing-library/react';

import { APPS } from '@proton/shared/lib/constants';

import { useUnlimitedToDuoDiscountedTelemetry } from './useUnlimitedToDuoDiscountedTelemetry';

const getSubscriptionForApp = vi.fn().mockResolvedValue({ allSubscriptions: [], subscriptionForApp: undefined });

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useGetSubscriptionForApp: () => getSubscriptionForApp,
}));
vi.mock('@proton/account/user/hooks', () => ({ useGetUser: () => async () => ({}) }));
vi.mock('@proton/account/userSettings/hooks', () => ({ useGetUserSettings: () => async () => ({ Telemetry: false }) }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: APPS.PROTONACCOUNT }) }));

it('requests the Mail subscription for offer events on the Account Mail dashboard', () => {
    const originalUrl = window.location.href;
    try {
        window.history.replaceState(null, '', '/mail/dashboard');
        const { result } = renderHook(() => useUnlimitedToDuoDiscountedTelemetry());

        result.current.sendReportClickTopNavbar();

        expect(getSubscriptionForApp).toHaveBeenCalledWith(APPS.PROTONMAIL);
    } finally {
        window.history.replaceState(null, '', originalUrl);
    }
});
