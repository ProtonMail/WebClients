import type { PropsWithChildren } from 'react';
import { MemoryRouter } from 'react-router-dom';

import { render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementCatalogForSubscriptions } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { VPNClientsSection } from './index';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({ useAllSubscriptions: vi.fn() }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({ useEntitlementCatalogForSubscriptions: vi.fn() }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: vi.fn() }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => false }));
vi.mock('@proton/shared/lib/helpers/storage', () => ({ getItem: () => undefined, setItem: vi.fn() }));
vi.mock('../../hooks/useFetchDownloadLinks', () => ({ useFetchDownloadLinks: () => ({}) }));
vi.mock('./FeedbackSurveyModalWrapper', () => ({
    FeedbackSurveyModalWrapper: ({ children }: PropsWithChildren) => children,
}));
vi.mock('./FeedbackSurvey/FeedbackSurveyModal', () => ({
    FeedbackSurveyModal: ({ open, subscription }: { open: boolean; subscription: Subscription }) =>
        open ? <div data-testid="survey">{subscription.Plans[0].Name}</div> : null,
}));

const catalog = buildEntitlementCatalog({
    [PLANS.MAIL]: [EntitlementName.FlagsInbox],
    [PLANS.LUMO]: [EntitlementName.FlagsLumo],
    [PLANS.VPN2024]: [EntitlementName.FlagsVpn],
});

const renderForNewVpnUser = (subscriptions: Subscription[]) => {
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
    vi.mocked(useUser).mockReturnValue([
        { hasPaidVpn: true, CreateTime: Math.floor(Date.now() / 1000) } as UserModel,
        false,
    ] as ReturnType<typeof useUser>);

    render(
        <MemoryRouter>
            <VPNClientsSection />
        </MemoryRouter>
    );
};

describe('VPNClientsSection feedback survey', () => {
    beforeEach(() => {
        vi.mocked(useEntitlementCatalogForSubscriptions).mockReturnValue({
            entitlementCatalog: catalog,
            isLoading: false,
        });
        vi.mocked(useConfig).mockReturnValue({ APP_NAME: APPS.PROTONACCOUNT } as ReturnType<typeof useConfig>);
    });

    it('reports the VPN subscription when another subscription comes first', () => {
        renderForNewVpnUser([buildSubscription(PLANS.LUMO), buildSubscription(PLANS.VPN2024)]);

        expect(screen.getByTestId('survey')).toHaveTextContent(PLANS.VPN2024);
    });

    it('reports the only subscription when it grants VPN', () => {
        renderForNewVpnUser([buildSubscription(PLANS.VPN2024)]);

        expect(screen.getByTestId('survey')).toHaveTextContent(PLANS.VPN2024);
    });
});
