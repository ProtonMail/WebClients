import { renderHook } from '@testing-library/react';

import { useAccountSessions } from '@proton/account/accountSessions/hooks';
import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalogForSubscriptions } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { useTrialInfo } from '@proton/payments-hooks/ui/hooks/useTrialInfo';
import { PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { useTrialOnlyPaymentMethods } from '../../hooks/useTrialOnlyPaymentMethods';
import { useReferral } from './useReferral';
import { useUserDropdownInfo } from './useUserDropdownInfo';

vi.mock('react-router-dom', () => ({
    useLocation: () => ({ pathname: '/inbox' }),
}));
vi.mock('@proton/account/accountSessions/hooks', () => ({ useAccountSessions: vi.fn() }));
vi.mock('@proton/account/allSubscriptions/hooks', () => ({ useAllSubscriptions: vi.fn() }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({ useEntitlementCatalogForSubscriptions: vi.fn() }));
vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: vi.fn() }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: vi.fn() }));
vi.mock('@proton/payments-hooks/ui/hooks/useTrialInfo', () => ({ useTrialInfo: vi.fn() }));
vi.mock('../../hooks/useTrialOnlyPaymentMethods', () => ({ useTrialOnlyPaymentMethods: vi.fn() }));
vi.mock('./useReferral', () => ({ useReferral: vi.fn() }));

const catalog = buildEntitlementCatalog({
    [PLANS.VPN2024]: [EntitlementName.FlagsVpn],
    [PLANS.MAIL]: [EntitlementName.FlagsInbox],
});

const trialUser = { isFree: false, hasPassLifetime: false, Name: 'trial', Email: 'trial@example.com' } as UserModel;

const renderInApp = (appName: APP_NAMES, settingsApp: APP_NAMES = appName) => {
    vi.mocked(useConfig).mockReturnValue({ APP_NAME: appName } as ReturnType<typeof useConfig>);
    return renderHook(() => useUserDropdownInfo({ app: settingsApp })).result.current.upgrade;
};

describe('useUserDropdownInfo upgrade link', () => {
    beforeEach(() => {
        vi.mocked(useUser).mockReturnValue([trialUser, false]);
        vi.mocked(useOrganization).mockReturnValue([undefined, false]);
        vi.mocked(useEntitlementCatalogForSubscriptions).mockReturnValue({
            entitlementCatalog: catalog,
            isLoading: false,
        });
        vi.mocked(useTrialInfo).mockReturnValue({ hasAtLeastOneTrial: true, hasAtLeastOneB2BTrial: false });
        vi.mocked(useTrialOnlyPaymentMethods).mockReturnValue(false);
        vi.mocked(useReferral).mockReturnValue({} as ReturnType<typeof useReferral>);
        vi.mocked(useAccountSessions).mockReturnValue({} as ReturnType<typeof useAccountSessions>);
        vi.mocked(useAllSubscriptions).mockReturnValue([
            [buildSubscription(PLANS.VPN2024), buildSubscription(PLANS.MAIL)],
            false,
        ]);
    });

    it('opens the plan of the subscription that covers Mail when opened in Mail', () => {
        expect(renderInApp(APPS.PROTONMAIL)).toEqual({
            display: true,
            url: '/checkout/mail2022?target=compare&ref=upsell_mail-button-user-dropdown',
        });
    });

    it('opens the plan of the subscription that covers VPN when opened in VPN settings', () => {
        expect(renderInApp(APPS.PROTONVPN_SETTINGS).url).toBe(
            '/checkout/vpn2024?target=compare&ref=upsell_vpn-button-user-dropdown'
        );
    });

    it('opens the plan of the subscription that covers Mail on the Mail settings of the account app', () => {
        expect(renderInApp(APPS.PROTONACCOUNT, APPS.PROTONMAIL).url).toBe(
            '/checkout/mail2022?target=compare&ref=upsell_mail-button-user-dropdown_settings'
        );
    });

    it('links free users to the upgrade page without a plan', () => {
        vi.mocked(useUser).mockReturnValue([{ ...trialUser, isFree: true } as UserModel, false]);
        vi.mocked(useAllSubscriptions).mockReturnValue([[], false]);

        expect(renderInApp(APPS.PROTONMAIL).url).toBe('/upgrade?ref=upsell_mail-button-user-dropdown');
    });
});
