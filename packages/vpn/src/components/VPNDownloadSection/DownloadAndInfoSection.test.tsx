import { fireEvent, render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import {
    useEntitlementCatalog,
    useEntitlementCatalogForSubscriptions,
    useEntitlementCatalogWhen,
} from '@proton/account/entitlementCatalog/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import {
    useSubscriptionModal,
    useSubscriptionModalRaw,
} from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { APPS } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import { buildUser } from '@proton/shared/testing/buildUser';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { VPNDownloadAndInfoSection } from './DownloadAndInfoSection';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({ useAllSubscriptions: vi.fn() }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalog: vi.fn(),
    useEntitlementCatalogForSubscriptions: vi.fn(),
    useEntitlementCatalogWhen: vi.fn(),
}));
vi.mock('@proton/account/subscription/hooks', () => ({ useSubscription: vi.fn() }));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/app-context/useApi', () => ({ useApi: () => vi.fn() }));
vi.mock('@proton/app-context/useConfig', () => ({ useConfig: () => ({ APP_NAME: 'proton-account' }) }));
vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({
    useSubscriptionModal: vi.fn(),
    useSubscriptionModalRaw: vi.fn(),
}));
vi.mock('@proton/shared/lib/helpers/metrics', () => ({ sendTelemetryReport: vi.fn() }));
vi.mock('./DownloadSection', () => ({ DownloadSection: () => null }));

const openSubscriptionModal = vi.fn();

const mockSubscriptions = (subscriptions: Subscription[]) => {
    const [first, ...others] = subscriptions;
    vi.mocked(useAllSubscriptions).mockReturnValue([subscriptions, false]);
    vi.mocked(useSubscription).mockReturnValue([
        first ? { ...first, SecondarySubscriptions: others } : undefined,
        false,
    ] as ReturnType<typeof useSubscription>);
};

const renderFor = (subscriptionPlans: PLANS[], userOverrides: Parameters<typeof buildUser>[0] = {}) => {
    vi.mocked(useUser).mockReturnValue([
        buildUser({ isFree: subscriptionPlans.length === 0, canPay: true, ...userOverrides }),
        false,
    ]);
    mockSubscriptions(
        subscriptionPlans.map((plan, index) =>
            buildSubscription(plan, { ID: `subscription-${index}`, Cycle: CYCLE.YEARLY })
        )
    );
    return render(<VPNDownloadAndInfoSection app={APPS.PROTONVPN_SETTINGS} />);
};

const setLumoMultiSubscriptions = (enabled: boolean) =>
    mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions' && enabled);

const getSubtitle = (container: HTMLElement) =>
    container.querySelector('.DashboardGrid-SectionSubtitle')?.textContent ?? null;

const unlimitedCardTitle = 'Connect 10 devices at once';
const routerCardTitle = 'Protect your whole household with 1 device';

describe('VPNDownloadAndInfoSection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useEntitlementCatalog).mockReturnValue([multiSubscriptionTestCatalog, false]);
        vi.mocked(useEntitlementCatalogWhen).mockReturnValue({
            entitlementCatalog: multiSubscriptionTestCatalog,
            isLoading: false,
        });
        vi.mocked(useEntitlementCatalogForSubscriptions).mockReturnValue({
            entitlementCatalog: multiSubscriptionTestCatalog,
            isLoading: false,
        });
        setLumoMultiSubscriptions(true);
        vi.mocked(useSubscriptionModal).mockReturnValue([openSubscriptionModal, false, true]);
        vi.mocked(useSubscriptionModalRaw).mockReturnValue(openSubscriptionModal);
    });

    it('offers VPN Plus and the router card to a free user', () => {
        const { container } = renderFor([]);

        expect(getSubtitle(container)).toBe('Connect to 10 devices at once with VPN Plus. Upgrade');
        expect(screen.getByLabelText(routerCardTitle)).toBeInTheDocument();
        expect(screen.queryByLabelText(unlimitedCardTitle)).not.toBeInTheDocument();

        fireEvent.click(screen.getByTestId('cta:upgrade-plan'));

        expect(openSubscriptionModal).toHaveBeenCalledWith(
            expect.objectContaining({ step: SUBSCRIPTION_STEPS.CHECKOUT, plan: PLANS.VPN2024 })
        );
    });

    it.each([[[PLANS.MAIL]], [[PLANS.PASS_FAMILY]], [[PLANS.LUMO]]] as const)(
        'offers Proton Unlimited to %j',
        (subscriptionPlans) => {
            const { container } = renderFor([...subscriptionPlans]);

            expect(getSubtitle(container)).toBe('Connect to 10 devices at once with Proton Unlimited. Upgrade');
            expect(screen.queryByLabelText(routerCardTitle)).not.toBeInTheDocument();

            fireEvent.click(screen.getByTestId('cta:upgrade-plan'));
            fireEvent.click(screen.getByLabelText(unlimitedCardTitle));

            expect(openSubscriptionModal).toHaveBeenCalledTimes(2);
            expect(openSubscriptionModal).toHaveBeenNthCalledWith(1, expect.objectContaining({ plan: PLANS.BUNDLE }));
            expect(openSubscriptionModal).toHaveBeenNthCalledWith(2, expect.objectContaining({ plan: PLANS.BUNDLE }));
        }
    );

    it('offers Lumo Plus nothing while LumoMultiSubscriptions is off, because Proton Unlimited would replace Lumo Plus', () => {
        setLumoMultiSubscriptions(false);
        const { container } = renderFor([PLANS.LUMO]);

        expect(getSubtitle(container)).toBe('Start protecting your devices with the Proton VPN app.');
        expect(screen.queryByLabelText(unlimitedCardTitle)).not.toBeInTheDocument();
    });

    it('offers Mail Plus and Pass Plus nothing while LumoMultiSubscriptions is on, because the purchase rules refuse Proton Unlimited', () => {
        const { container } = renderFor([PLANS.MAIL, PLANS.PASS]);

        expect(getSubtitle(container)).toBe('Start protecting your devices with the Proton VPN app.');
        expect(screen.getByLabelText(routerCardTitle)).toBeInTheDocument();
        expect(screen.queryByLabelText(unlimitedCardTitle)).not.toBeInTheDocument();
    });

    it.each([[[PLANS.VPN2024]], [[PLANS.MAIL, PLANS.VPN2024]], [[PLANS.BUNDLE]]] as const)(
        'offers no upgrade to %j, who already has VPN',
        (subscriptionPlans) => {
            const { container } = renderFor([...subscriptionPlans]);

            expect(getSubtitle(container)).toBe('Start protecting your devices with the Proton VPN app.');
            expect(screen.queryByTestId('cta:upgrade-plan')).not.toBeInTheDocument();
            expect(screen.getByLabelText(routerCardTitle)).toBeInTheDocument();
            expect(screen.queryByLabelText(unlimitedCardTitle)).not.toBeInTheDocument();
        }
    );

    it('offers nothing to a paid member who cannot read the subscriptions', () => {
        vi.mocked(useUser).mockReturnValue([buildUser({ isFree: false, canPay: true }), false]);
        mockSubscriptions([]);

        const { container } = render(<VPNDownloadAndInfoSection app={APPS.PROTONVPN_SETTINGS} />);

        expect(getSubtitle(container)).toBe('Start protecting your devices with the Proton VPN app.');
        expect(screen.getByLabelText(routerCardTitle)).toBeInTheDocument();
    });

    it('hides the subtitle from users who cannot pay', () => {
        const { container } = renderFor([PLANS.MAIL], { canPay: false });

        expect(getSubtitle(container)).toBeNull();
    });

    it('reports the billing cycle of the subscription for VPN when the upgrade opens', () => {
        vi.mocked(useUser).mockReturnValue([buildUser({ isFree: false, canPay: true }), false]);
        mockSubscriptions([
            buildSubscription(PLANS.MAIL, { ID: 'mail', Cycle: CYCLE.MONTHLY }),
            buildLumoSubscription(PLANS.LUMO, { ID: 'lumo', Cycle: CYCLE.YEARLY }),
        ]);
        render(<VPNDownloadAndInfoSection app={APPS.PROTONVPN_SETTINGS} />);

        fireEvent.click(screen.getByTestId('cta:upgrade-plan'));
        openSubscriptionModal.mock.calls[0][0].onMount();

        expect(sendTelemetryReport).toHaveBeenCalledWith(
            expect.objectContaining({
                dimensions: expect.objectContaining({ billing_cycle: String(CYCLE.MONTHLY) }),
            })
        );
    });
});
