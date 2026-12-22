import { fireEvent, screen } from '@testing-library/react';

import { useEntitlementCatalog, useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { ADDON_NAMES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { type Entitlement, EntitlementScope, EntitlementType } from '@proton/payments/core/entitlements/interface';
import type { PlanIDs } from '@proton/payments/core/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { makeEntitlements } from '@proton/payments/testing/makeEntitlements';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import { buildPreloadedState } from '../../../../../testing/buildPreloadedState';
import { renderWithProviders } from '../../../../../testing/renderWithProviders';
import BundleUpsellBanner from './BundleUpsellBanner';
import MeetAddonBanner from './meet/MeetAddonBanner';
import WorkspaceFromFreeBanner2 from './meet/WorkspaceFromFreeBanner2';

const mockOpenSubscriptionModal = vi.fn();
vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({
    __esModule: true,
    useSubscriptionModal: () => [mockOpenSubscriptionModal, false],
    useSubscriptionModalRaw: () => mockOpenSubscriptionModal,
}));
vi.mock('../../../../../hooks/useLoad');
vi.mock('@proton/account/entitlementCatalog/hooks', async () => ({
    ...(await vi.importActual('@proton/account/entitlementCatalog/hooks')),
    useEntitlementCatalog: vi.fn(),
    useEntitlementCatalogWhen: vi.fn(),
}));

const paidAdmin: Partial<UserModel> = { isFree: false, isPaid: true, canPay: true, Subscribed: 1 };
const freeUser: Partial<UserModel> = { isFree: true, isPaid: false, canPay: true, Subscribed: 0 };
const member: Partial<UserModel> = { isFree: false, isPaid: true, canPay: false, isMember: true, Subscribed: 1 };

const yearly = (plan: PLANS | PlanIDs, override: Partial<Subscription> = {}) =>
    buildSubscription(
        typeof plan === 'string'
            ? { planName: plan, cycle: CYCLE.YEARLY, currency: 'EUR' }
            : { planIDs: plan, cycle: CYCLE.YEARLY, currency: 'EUR' },
        { ID: `${JSON.stringify(plan)}-${override.External ?? 'web'}`, ...override }
    );

const mailPlus = yearly(PLANS.MAIL);
const iosMailPlus = yearly(PLANS.MAIL, { External: SubscriptionPlatform.iOS });
const passPlus = yearly(PLANS.PASS);
const webLumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'web-lumo', Currency: 'EUR' });
const iosLumoPlus = buildLumoSubscription(PLANS.LUMO, {
    ID: 'ios-lumo',
    Currency: 'EUR',
    External: SubscriptionPlatform.iOS,
});

const flagsMeet: Entitlement = {
    Name: EntitlementName.FlagsMeet,
    Type: EntitlementType.Switch,
    Quantity: 1,
    Scope: EntitlementScope.Organization,
};

const render = (
    ui: React.ReactElement,
    {
        user,
        subscriptions,
        hasMeet = false,
        plans,
    }: { user: Partial<UserModel>; subscriptions: readonly Subscription[]; hasMeet?: boolean; plans?: Plan[] }
) => {
    const [first, ...others] = subscriptions;

    return renderWithProviders(ui, {
        preloadedState: buildPreloadedState({
            user,
            subscription: first ? { ...first, SecondarySubscriptions: others } : undefined,
            entitlements: makeEntitlements(hasMeet ? [flagsMeet] : []),
            plans,
        }),
    });
};

const settle = () => new Promise((resolve) => setTimeout(resolve, 0));

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useEntitlementCatalog).mockReturnValue([multiSubscriptionTestCatalog, false]);
    vi.mocked(useEntitlementCatalogWhen).mockReturnValue({
        entitlementCatalog: multiSubscriptionTestCatalog,
        isLoading: false,
    });
    mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
});

describe.each([
    { banner: 'BundleUpsellBanner', Banner: BundleUpsellBanner, plan: PLANS.BUNDLE, text: 'Explore Proton Unlimited' },
    {
        banner: 'WorkspaceFromFreeBanner2',
        Banner: WorkspaceFromFreeBanner2,
        plan: PLANS.BUNDLE_PRO_2024,
        text: 'Explore Workspace Standard',
    },
] as const)('$banner', ({ Banner, plan, text }) => {
    it.each([
        { holder: 'a free user', user: freeUser, subscriptions: [], shown: true },
        { holder: 'Mail Plus', user: paidAdmin, subscriptions: [mailPlus], shown: true },
        {
            holder: 'Mail Plus + Pass Plus, which one plan cannot replace together',
            user: paidAdmin,
            subscriptions: [mailPlus, passPlus],
            shown: false,
        },
        { holder: 'Mail Plus on iOS', user: paidAdmin, subscriptions: [iosMailPlus], shown: false },
        {
            holder: 'Mail Plus on iOS + Pass Plus',
            user: paidAdmin,
            subscriptions: [iosMailPlus, passPlus],
            shown: false,
        },
        {
            holder: 'Mail Plus + Unlimited',
            user: paidAdmin,
            subscriptions: [mailPlus, yearly(PLANS.BUNDLE)],
            shown: false,
        },
        { holder: 'a member, who cannot pay', user: member, subscriptions: [], shown: false },
    ] as const)('is shown to $holder: $shown', async ({ user, subscriptions, shown }) => {
        render(<Banner />, { user, subscriptions });

        if (shown) {
            fireEvent.click(await screen.findByRole('button', { name: text }));
            expect(mockOpenSubscriptionModal).toHaveBeenCalledWith({ step: SUBSCRIPTION_STEPS.PLAN_SELECTION, plan });
            return;
        }

        await settle();
        expect(screen.queryByRole('button', { name: text })).not.toBeInTheDocument();
    });

    describe('while LumoMultiSubscriptions is off', () => {
        beforeEach(() => {
            mockUseFlag(false);
        });

        it.each([
            { holder: 'Mail Plus on iOS + Pass Plus', subscriptions: [iosMailPlus, passPlus], shown: true },
            { holder: 'Mail Plus on iOS', subscriptions: [iosMailPlus], shown: false },
            { holder: 'Mail Plus + Unlimited', subscriptions: [mailPlus, yearly(PLANS.BUNDLE)], shown: false },
        ] as const)('is shown to $holder: $shown', async ({ subscriptions, shown }) => {
            render(<Banner />, { user: paidAdmin, subscriptions });

            if (shown) {
                expect(await screen.findByRole('button', { name: text })).toBeInTheDocument();
                return;
            }

            await settle();
            expect(screen.queryByRole('button', { name: text })).not.toBeInTheDocument();
        });
    });
});

describe('BundleUpsellBanner price', () => {
    const findMonthlyPrice = () => screen.findByText(/\/month$/);

    it('uses the account currency, not the store currency of a Lumo Plus on iOS', async () => {
        const iosLumoPlusInUsd = buildLumoSubscription(PLANS.LUMO, {
            ID: 'ios-lumo-usd',
            Currency: 'USD',
            External: SubscriptionPlatform.iOS,
        });

        render(<BundleUpsellBanner />, {
            user: { ...paidAdmin, Currency: 'EUR' },
            subscriptions: [iosLumoPlusInUsd],
        });

        expect(await findMonthlyPrice()).toHaveTextContent(/^9\.99\s€\/month$/);
    });

    it('shows the currency of the price it found when Unlimited has no price in the regional currency', async () => {
        const mailPlusInBrl = buildSubscription(
            { planName: PLANS.MAIL, cycle: CYCLE.YEARLY, currency: 'BRL' },
            { ID: 'mail-plus-brl' }
        );
        const plansWithoutUnlimitedInBrl = getLongTestPlans('BRL').filter(
            (plan) => !(plan.Name === PLANS.BUNDLE && plan.Currency === 'BRL')
        );

        render(<BundleUpsellBanner />, {
            user: { ...paidAdmin, Currency: 'BRL' },
            subscriptions: [mailPlusInBrl],
            plans: plansWithoutUnlimitedInBrl,
        });

        expect(await findMonthlyPrice()).toHaveTextContent(/^US\$9\.99\/month$/);
    });
});

describe('Banners that depend on the plan the Lumo subscription allows', () => {
    it.each([
        { holder: 'web Lumo Plus + Mail Plus', subscriptions: [mailPlus, webLumoPlus] },
        { holder: 'Lumo Plus on iOS', subscriptions: [iosLumoPlus] },
    ] as const)('$holder sees Unlimited, which can run next to Lumo, but not Workspace', async ({ subscriptions }) => {
        render(
            <>
                <BundleUpsellBanner />
                <WorkspaceFromFreeBanner2 />
            </>,
            { user: paidAdmin, subscriptions }
        );

        expect(await screen.findByRole('button', { name: 'Explore Proton Unlimited' })).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'Explore Workspace Standard' })).not.toBeInTheDocument();
    });
});

describe('MeetAddonBanner', () => {
    const lumoPlusWithMeet = yearly({ [PLANS.LUMO]: 1, [ADDON_NAMES.MEET_LUMO]: 1 });

    it('offers the Meet addon on the subscription that supports it', async () => {
        const lumoUltra = buildLumoSubscription(PLANS.LUMO_ULTRA, { ID: 'web-lumo-ultra', Currency: 'EUR' });
        render(<MeetAddonBanner />, { user: paidAdmin, subscriptions: [lumoUltra, mailPlus] });

        fireEvent.click(await screen.findByRole('button', { name: 'Add Meet Professional' }));

        expect(mockOpenSubscriptionModal).toHaveBeenCalledWith({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            disablePlanSelection: true,
            disableCycleSelector: true,
            planIDs: { [PLANS.MAIL]: 1, [ADDON_NAMES.MEET_MAIL]: 1 },
        });
    });

    it('offers the Meet addon on a web subscription, never on a store one', async () => {
        render(<MeetAddonBanner />, { user: paidAdmin, subscriptions: [iosMailPlus, webLumoPlus] });

        fireEvent.click(await screen.findByRole('button', { name: 'Add Meet Professional' }));

        expect(mockOpenSubscriptionModal).toHaveBeenCalledWith({
            step: SUBSCRIPTION_STEPS.CHECKOUT,
            disablePlanSelection: true,
            disableCycleSelector: true,
            planIDs: { [PLANS.LUMO]: 1, [ADDON_NAMES.MEET_LUMO]: 1 },
        });
    });

    it('is hidden when only a store subscription supports the Meet addon', async () => {
        render(<MeetAddonBanner />, { user: paidAdmin, subscriptions: [iosMailPlus] });

        await settle();
        expect(screen.queryByRole('button', { name: 'Add Meet Professional' })).not.toBeInTheDocument();
    });

    it('is hidden when another subscription already grants Meet', async () => {
        render(<MeetAddonBanner />, {
            user: paidAdmin,
            subscriptions: [mailPlus, lumoPlusWithMeet],
            hasMeet: true,
        });

        await settle();
        expect(screen.queryByRole('button', { name: 'Add Meet Professional' })).not.toBeInTheDocument();
    });

    it('is hidden for a member, who cannot read the subscriptions', async () => {
        render(<MeetAddonBanner />, { user: member, subscriptions: [] });

        await settle();
        expect(screen.queryByRole('button', { name: 'Add Meet Professional' })).not.toBeInTheDocument();
    });
});
