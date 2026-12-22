import { screen, waitFor } from '@testing-library/react';

import { useEntitlementCatalog, useEntitlementCatalogWhen } from '@proton/account/entitlementCatalog/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { EntitlementCatalog } from '@proton/payments/core/entitlements/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { getPlansMap } from '@proton/payments/core/subscription/plans-map-wrapper';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getLongTestPlans } from '@proton/payments/testing/data-plans';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { SubscriptionPlatform } from '@proton/shared/lib/payments/subscription/constants';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';
import { useVariant } from '@proton/unleash/useVariant';

import { buildPreloadedState } from '../../../../testing/buildPreloadedState';
import { renderWithProviders } from '../../../../testing/renderWithProviders';
import { YourPlanUpsellsSectionV2 } from './YourPlanUpsellsSectionV2';

const { mockBannerModule } = vi.hoisted(() => ({
    mockBannerModule: async (name: string, hooks: Record<string, string[]> = {}) => {
        const { createElement } = await import('react');
        const Banner = ({
            subscription,
            upsells,
        }: {
            subscription?: { ID: string };
            upsells?: { plan: string; show24MonthPlan?: boolean }[];
        }) =>
            createElement('div', {
                'data-testid': 'upsell-banner',
                'data-banner': name,
                'data-subscription': subscription?.ID ?? 'none',
                'data-upsells': upsells?.map((upsell) => upsell.plan).join(',') ?? '',
                'data-24-months': String(upsells?.some((upsell) => upsell.show24MonthPlan) ?? false),
            });
        const toUpsells = (plans: string[], show24MonthPlan = false) =>
            plans.map((plan) => ({ plan, show24MonthPlan }));
        const hookExports = Object.fromEntries(
            Object.entries(hooks).map(([hookName, plans]) => [
                hookName,
                ({ planToUpsell, show24MonthPlan }: { planToUpsell?: string; show24MonthPlan?: boolean }) => ({
                    upsells: toUpsells(planToUpsell ? [planToUpsell] : plans, show24MonthPlan),
                    b2bMonthlyUpsells: toUpsells(['meetbiz2025']),
                    b2bYearlyUpsells: toUpsells(['meetbiz2025']),
                    handleExplorePlans: () => {},
                }),
            ])
        );

        return { __esModule: true, default: Banner, ...hookExports };
    },
}));

vi.mock('./Upsells/VpnPlusFromFree', () =>
    mockBannerModule('VpnPlusFromFree', { useVpnPlusFromFreeUpsells: ['vpn2024'] })
);
vi.mock('./Upsells/UnlimitedBannerGradient', () =>
    mockBannerModule('UnlimitedBannerGradient', { useUnlimitedBannerGradientUpsells: ['bundle2022'] })
);
vi.mock('./Upsells/CurrentPlanInfoSection', () => mockBannerModule('CurrentPlanInfoWithUpsellSection'));
vi.mock('./Upsells/VpnPlusExtendSubscription', () =>
    mockBannerModule('VpnPlusExtendSubscription', { useVpnPlusExtendSubscription: ['vpn2024'] })
);
vi.mock('./Upsells/mail/MailPlusFromFree', () =>
    mockBannerModule('MailPlusFromFree', { useMailPlusFromFreeUpsells: ['mail2022'] })
);
vi.mock('./Upsells/mail/MailPlusExtendSubscription', () =>
    mockBannerModule('MailPlusExtendSubscription', { useMailPlusExtendSubscription: ['mail2022'] })
);
vi.mock('./Upsells/pass/PassPlusFromFree', () =>
    mockBannerModule('PassPlusFromFree', { usePassPlusFromFreeUpsells: ['pass2023'] })
);
vi.mock('./Upsells/pass/PassPlusExtendSubscription', () =>
    mockBannerModule('PassPlusExtendSubscription', { usePassPlusExtendSubscription: ['pass2023'] })
);
vi.mock('./Upsells/pass/PassFamilyBannerExtendSubscription', () =>
    mockBannerModule('PassFamilyBannerExtendSubscription', {
        usePassFamilyBannerExtendSubscription: ['passfamily2024'],
    })
);
vi.mock('./Upsells/drive/DrivePlusExtendSubscription', () =>
    mockBannerModule('DrivePlusExtendSubscription', { useDrivePlusExtendSubscription: [] })
);
vi.mock('./Upsells/drive/DrivePlusFromFreeBanner', () => mockBannerModule('DrivePlusFromFreeBanner'));
vi.mock('./Upsells/meet/MeetProfessionalFromFree', () =>
    mockBannerModule('MeetProfessionalFromFree', { useMeetProfessionalFromFreeUpsells: ['meet2026'] })
);
vi.mock('./Upsells/UnlimitedBannerExtendSubscription', () =>
    mockBannerModule('UnlimitedBannerExtendSubscription', { useUnlimitedBannerExtendSubscription: ['bundle2022'] })
);
vi.mock('./Upsells/DuoBannerExtendSubscription', () =>
    mockBannerModule('DuoBannerExtendSubscription', { useDuoBannerExtendSubscription: ['duo2024'] })
);
vi.mock('./Upsells/FamilyBannerExtendSubscription', () =>
    mockBannerModule('FamilyBannerExtendSubscription', { useFamilyBannerExtendSubscription: ['family2022'] })
);
vi.mock('./Upsells/VisionaryExtendSubscription', () =>
    mockBannerModule('VisionaryExtendSubscription', { useVisionaryExtendSubscription: ['visionary2022'] })
);
vi.mock('./Upsells/DuoBanner', () => mockBannerModule('DuoBanner'));
vi.mock('./Upsells/ExploreGroupPlansBanner', () => mockBannerModule('ExploreGroupPlansBanner'));
vi.mock('./Upsells/FamilyBanner', () => mockBannerModule('FamilyBanner'));
vi.mock('./Upsells/FamilyUpgradeBanner', () => mockBannerModule('FamilyUpgradeBanner'));
vi.mock('./Upsells/PBSB2BBanner', () => mockBannerModule('PBSB2BBanner'));
vi.mock('./Upsells/UnlimitedBannerPlain', () => mockBannerModule('UnlimitedBannerPlain'));
vi.mock('./Upsells/VPNB2BBanner', () => mockBannerModule('VPNB2BBanner'));
vi.mock('./Upsells/meet/MeetAddonBanner', () => mockBannerModule('MeetAddonBanner'));
vi.mock('./Upsells/meet/WorkspaceBanner', () => mockBannerModule('WorkspaceBanner'));
vi.mock('./Upsells/visionary/VisionaryUpsellCards', () => mockBannerModule('VisionaryUpsellCards'));

vi.mock('@proton/app-context/useConfig');
vi.mock('../../../../hooks/useLoad');
vi.mock('../subscriptionModalContext', () => ({
    __esModule: true,
    useSubscriptionModal: () => [vi.fn(), false],
    useSubscriptionModalRaw: () => vi.fn(),
}));
vi.mock('@proton/account/entitlementCatalog/hooks', async () => ({
    ...(await vi.importActual('@proton/account/entitlementCatalog/hooks')),
    useEntitlementCatalog: vi.fn(),
    useEntitlementCatalogWhen: vi.fn(),
}));
vi.mock('@proton/payments-hooks/ui/context/paymentsContext', () => ({
    __esModule: true,
    usePayments: () => ({ preloaded: true, billingAddress: { CountryCode: 'CH' } }),
    isPaymentsPreloaded: () => true,
}));
const plansMap = getPlansMap(getLongTestPlans(), 'EUR', false);
vi.mock('@proton/payments-hooks/ui/hooks/usePreferredPlansMap', () => ({
    __esModule: true,
    usePreferredPlansMap: () => ({ plansMap, plansMapLoading: false }),
}));
vi.mock('@proton/payments-hooks/client-extensions/useAutomaticCurrency', () => ({
    __esModule: true,
    useAutomaticCurrency: () => ['EUR', false],
}));
vi.mock('@proton/unleash/useVariant', () => ({
    __esModule: true,
    useVariant: vi.fn(),
}));

const catalogWithMeetPlus: EntitlementCatalog = {
    ...multiSubscriptionTestCatalog,
    Plans: [
        ...multiSubscriptionTestCatalog.Plans,
        ...buildEntitlementCatalog({ [PLANS.MEET]: [EntitlementName.FlagsMeet, EntitlementName.MultiUser] }).Plans,
    ],
};

const noReadableSubscription = FREE_SUBSCRIPTION as unknown as Subscription;

const paidAdmin: Partial<UserModel> = { isFree: false, isPaid: true, canPay: true, Subscribed: 1 };
const freeUser: Partial<UserModel> = { isFree: true, isPaid: false, canPay: true, Subscribed: 0 };
const member: Partial<UserModel> = { isFree: false, isPaid: true, canPay: false, isMember: true, Subscribed: 1 };

const subscriptionOf = (planName: PLANS, cycle: CYCLE = CYCLE.YEARLY) =>
    buildSubscription({ planName, cycle, currency: 'EUR' }, { ID: `${planName}-${cycle}` });

const mailPlusMonthly = subscriptionOf(PLANS.MAIL, CYCLE.MONTHLY);
const vpnPlusYearly = subscriptionOf(PLANS.VPN2024);
const vpnPlusTwoYears = subscriptionOf(PLANS.VPN2024, CYCLE.TWO_YEARS);
const passFamilyYearly = subscriptionOf(PLANS.PASS_FAMILY);
const unlimitedYearly = subscriptionOf(PLANS.BUNDLE);
const duoYearly = subscriptionOf(PLANS.DUO);
const lumoPlus = buildLumoSubscription(PLANS.LUMO, { ID: 'lumo2024-12', Currency: 'EUR' });
const mailProfessional = subscriptionOf(PLANS.MAIL_PRO);
const fromStore = (subscription: Subscription, External: SubscriptionPlatform) => ({ ...subscription, External });
const passLifetimeAdmin: Partial<UserModel> = { ...paidAdmin, Flags: { 'pass-lifetime': true } as UserModel['Flags'] };

const renderSection = async ({
    app,
    user,
    subscriptions,
    variant = 'A',
}: {
    app: APP_NAMES;
    user: Partial<UserModel>;
    subscriptions: readonly Subscription[];
    variant?: 'A' | 'B';
}) => {
    vi.mocked(useVariant).mockReturnValue({ name: variant, enabled: true } as ReturnType<typeof useVariant>);
    const [first, ...others] = subscriptions;

    renderWithProviders(<YourPlanUpsellsSectionV2 app={app} />, {
        preloadedState: buildPreloadedState({
            user,
            subscription: first ? { ...first, SecondarySubscriptions: others } : noReadableSubscription,
        }),
    });

    await waitFor(() => expect(document.querySelector('.circle-loader')).toBeNull());
};

const renderedBanners = () =>
    screen.queryAllByTestId('upsell-banner').map((element) => ({
        banner: element.dataset.banner,
        subscription: element.dataset.subscription,
        upsells: element.dataset.upsells,
    }));

beforeEach(() => {
    vi.clearAllMocks();
    vi.mocked(useConfig).mockReturnValue({ APP_NAME: APPS.PROTONACCOUNT } as ReturnType<typeof useConfig>);
    vi.mocked(useEntitlementCatalog).mockReturnValue([catalogWithMeetPlus, false]);
    vi.mocked(useEntitlementCatalogWhen).mockReturnValue({ entitlementCatalog: catalogWithMeetPlus, isLoading: false });
    mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions');
});

describe('YourPlanUpsellsSectionV2 with every subscription', () => {
    describe('with a single subscription or none, as before', () => {
        it.each([
            {
                holder: 'a free Mail user',
                app: APPS.PROTONMAIL,
                user: freeUser,
                subscriptions: [],
                variant: 'A',
                banners: [
                    { banner: 'MailPlusFromFree', subscription: 'none', upsells: 'mail2022' },
                    { banner: 'UnlimitedBannerGradient', subscription: 'none', upsells: 'bundle2022' },
                ],
            },
            {
                holder: 'a free VPN user, variant B, the combined plan card',
                app: APPS.PROTONVPN_SETTINGS,
                user: freeUser,
                subscriptions: [],
                variant: 'B',
                banners: [{ banner: 'CurrentPlanInfoWithUpsellSection', subscription: 'none', upsells: '' }],
            },
            {
                holder: 'Mail Plus monthly',
                app: APPS.PROTONMAIL,
                user: paidAdmin,
                subscriptions: [mailPlusMonthly],
                variant: 'A',
                banners: [
                    { banner: 'MailPlusExtendSubscription', subscription: 'mail2022-1', upsells: 'mail2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'UnlimitedBannerPlain', subscription: 'mail2022-1', upsells: '' },
                ],
            },
            {
                holder: 'Mail Plus monthly on the VPN dashboard, no VPN Plus upsell, which would replace Mail Plus',
                app: APPS.PROTONVPN_SETTINGS,
                user: paidAdmin,
                subscriptions: [mailPlusMonthly],
                variant: 'A',
                banners: [
                    { banner: 'MailPlusExtendSubscription', subscription: 'mail2022-1', upsells: 'mail2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'UnlimitedBannerPlain', subscription: 'mail2022-1', upsells: '' },
                ],
            },
            {
                holder: 'VPN Plus yearly, variant A',
                app: APPS.PROTONVPN_SETTINGS,
                user: paidAdmin,
                subscriptions: [vpnPlusYearly],
                variant: 'A',
                banners: [
                    { banner: 'UnlimitedBannerGradient', subscription: 'vpn2024-12', upsells: 'bundle2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                ],
            },
            {
                holder: 'VPN Plus two years, variant B',
                app: APPS.PROTONVPN_SETTINGS,
                user: paidAdmin,
                subscriptions: [vpnPlusTwoYears],
                variant: 'B',
                banners: [
                    { banner: 'UnlimitedBannerGradient', subscription: 'vpn2024-24', upsells: 'bundle2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'DuoBanner', subscription: 'vpn2024-24', upsells: '' },
                ],
            },
            {
                holder: 'Pass Family yearly',
                app: APPS.PROTONPASS,
                user: paidAdmin,
                subscriptions: [passFamilyYearly],
                variant: 'A',
                banners: [
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'FamilyUpgradeBanner', subscription: 'passfamily2024-12', upsells: '' },
                ],
            },
            {
                holder: 'Unlimited yearly',
                app: APPS.PROTONMAIL,
                user: paidAdmin,
                subscriptions: [unlimitedYearly],
                variant: 'A',
                banners: [
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'ExploreGroupPlansBanner', subscription: 'bundle2022-12', upsells: '' },
                ],
            },
            {
                holder: 'Duo yearly',
                app: APPS.PROTONMAIL,
                user: paidAdmin,
                subscriptions: [duoYearly],
                variant: 'A',
                banners: [
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'FamilyBanner', subscription: 'duo2024-12', upsells: '' },
                ],
            },
            {
                holder: 'a member on the Meet dashboard, who cannot read the subscriptions',
                app: APPS.PROTONMEET,
                user: member,
                subscriptions: [],
                variant: 'A',
                banners: [
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'WorkspaceBanner', subscription: 'none', upsells: '' },
                ],
            },
        ] as const)('shows $holder the same banners', async ({ banners, ...account }) => {
            await renderSection(account);

            expect(renderedBanners()).toEqual(banners);
        });
    });

    describe('with several subscriptions', () => {
        it.each([
            {
                holder: 'Lumo Plus + Mail Plus monthly on the Mail dashboard, the rows of Mail Plus',
                app: APPS.PROTONMAIL,
                subscriptions: [lumoPlus, mailPlusMonthly],
                variant: 'A',
                banners: [
                    { banner: 'MailPlusExtendSubscription', subscription: 'mail2022-1', upsells: 'mail2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'UnlimitedBannerPlain', subscription: 'mail2022-1', upsells: '' },
                ],
            },
            {
                holder: 'Lumo Plus + VPN Plus two years, variant B, on the VPN dashboard, without Duo',
                app: APPS.PROTONVPN_SETTINGS,
                subscriptions: [lumoPlus, vpnPlusTwoYears],
                variant: 'B',
                banners: [
                    { banner: 'UnlimitedBannerGradient', subscription: 'vpn2024-24', upsells: 'bundle2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                ],
            },
            {
                holder: 'Lumo Plus + VPN Plus two years, variant B, on the account dashboard, the rows of VPN Plus',
                app: APPS.PROTONACCOUNT,
                subscriptions: [lumoPlus, vpnPlusTwoYears],
                variant: 'B',
                banners: [
                    { banner: 'UnlimitedBannerGradient', subscription: 'vpn2024-24', upsells: 'bundle2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                ],
            },
            {
                holder: 'Lumo Plus + Mail Plus monthly on the VPN dashboard, no VPN Plus, which can run next to neither',
                app: APPS.PROTONVPN_SETTINGS,
                subscriptions: [lumoPlus, mailPlusMonthly],
                variant: 'A',
                banners: [
                    { banner: 'MailPlusExtendSubscription', subscription: 'mail2022-1', upsells: 'mail2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'UnlimitedBannerPlain', subscription: 'mail2022-1', upsells: '' },
                ],
            },
            {
                holder: 'Mail Plus + VPN Plus yearly on the VPN dashboard, no rows, since the purchase rules refuse every offer',
                app: APPS.PROTONVPN_SETTINGS,
                subscriptions: [subscriptionOf(PLANS.MAIL), vpnPlusYearly],
                variant: 'A',
                banners: [],
            },
            {
                holder: 'Mail Plus monthly + Pass Plus on the Pass dashboard, no rows, since the purchase rules refuse every offer',
                app: APPS.PROTONPASS,
                subscriptions: [mailPlusMonthly, subscriptionOf(PLANS.PASS)],
                variant: 'A',
                banners: [],
            },
            {
                holder: 'Lumo Plus + Unlimited on the Mail dashboard, without group plans',
                app: APPS.PROTONMAIL,
                subscriptions: [lumoPlus, unlimitedYearly],
                variant: 'A',
                banners: [{ banner: 'MeetAddonBanner', subscription: 'none', upsells: '' }],
            },
        ] as const)('shows $holder', async ({ banners, ...account }) => {
            await renderSection({ ...account, user: paidAdmin });

            expect(renderedBanners()).toEqual(banners);
        });

        it.each([true, false])(
            'shows web Duo next to App Store Lumo Plus no Family banner, since checkout refuses Family, with LumoMultiSubscriptions %s',
            async (lumoMultiSubscriptions) => {
                mockUseFlag().mockImplementation((name) => lumoMultiSubscriptions && name === 'LumoMultiSubscriptions');

                await renderSection({
                    app: APPS.PROTONMAIL,
                    user: paidAdmin,
                    subscriptions: [duoYearly, fromStore(lumoPlus, SubscriptionPlatform.iOS)],
                });

                expect(renderedBanners()).toEqual([{ banner: 'MeetAddonBanner', subscription: 'none', upsells: '' }]);
            }
        );
    });

    describe('without a subscription granting the product of the dashboard', () => {
        it.each([
            {
                holder: 'Lumo Plus on the Mail dashboard, the Mail Plus upsell',
                app: APPS.PROTONMAIL,
                variant: 'A',
                banners: [
                    { banner: 'MailPlusFromFree', subscription: 'lumo2024-12', upsells: 'mail2022' },
                    { banner: 'UnlimitedBannerGradient', subscription: 'lumo2024-12', upsells: 'bundle2022' },
                ],
            },
            {
                holder: 'Lumo Plus on the VPN dashboard, variant B, the VPN Plus upsell without the combined plan card',
                app: APPS.PROTONVPN_SETTINGS,
                variant: 'B',
                banners: [
                    { banner: 'VpnPlusFromFree', subscription: 'lumo2024-12', upsells: 'vpn2024' },
                    { banner: 'UnlimitedBannerGradient', subscription: 'lumo2024-12', upsells: 'bundle2022' },
                ],
            },
            {
                holder: 'Lumo Plus on the Meet dashboard, no Meet upsell, which would replace Lumo Plus',
                app: APPS.PROTONMEET,
                variant: 'A',
                banners: [
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'WorkspaceBanner', subscription: 'none', upsells: '' },
                ],
            },
        ] as const)('shows $holder', async ({ banners, ...account }) => {
            await renderSection({ ...account, user: paidAdmin, subscriptions: [lumoPlus] });

            expect(renderedBanners()).toEqual(banners);
        });
    });

    describe('with a subscription managed by a mobile store', () => {
        it.each([
            {
                holder: 'App Store Mail Plus monthly on the Mail dashboard, no rows, since the store subscription cannot change on web',
                app: APPS.PROTONMAIL,
                subscriptions: [fromStore(mailPlusMonthly, SubscriptionPlatform.iOS)],
                variant: 'A',
                banners: [],
            },
            {
                holder: 'Google Play VPN Plus yearly, variant A, on the VPN dashboard, no rows',
                app: APPS.PROTONVPN_SETTINGS,
                subscriptions: [fromStore(vpnPlusYearly, SubscriptionPlatform.Android)],
                variant: 'A',
                banners: [],
            },
            {
                holder: 'App Store Lumo Plus on the Mail dashboard, the Mail Plus upsell next to it',
                app: APPS.PROTONMAIL,
                subscriptions: [fromStore(lumoPlus, SubscriptionPlatform.iOS)],
                variant: 'A',
                banners: [
                    { banner: 'MailPlusFromFree', subscription: 'lumo2024-12', upsells: 'mail2022' },
                    { banner: 'UnlimitedBannerGradient', subscription: 'lumo2024-12', upsells: 'bundle2022' },
                ],
            },
        ] as const)('shows $holder', async ({ banners, ...account }) => {
            await renderSection({ ...account, user: paidAdmin });

            expect(renderedBanners()).toEqual(banners);
        });
    });

    describe('when no subscription grants the product of the dashboard', () => {
        it.each([
            { order: 'Lumo Plus first', subscriptions: [lumoPlus, mailPlusMonthly] },
            { order: 'Mail Plus first', subscriptions: [mailPlusMonthly, lumoPlus] },
        ] as const)(
            'shows a Pass Lifetime user with Lumo Plus + Mail Plus monthly the Mail Plus rows, $order',
            async ({ subscriptions }) => {
                await renderSection({ app: APPS.PROTONPASS, user: passLifetimeAdmin, subscriptions });

                expect(renderedBanners()).toEqual([
                    { banner: 'MailPlusExtendSubscription', subscription: 'mail2022-1', upsells: 'mail2022' },
                    { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
                    { banner: 'UnlimitedBannerPlain', subscription: 'mail2022-1', upsells: '' },
                ]);
            }
        );
    });

    it('shows a Pass Lifetime user with Lumo Plus + Drive Plus monthly on the Mail dashboard the Drive Plus rows, not the last-resort Pass Lifetime row', async () => {
        await renderSection({
            app: APPS.PROTONMAIL,
            user: passLifetimeAdmin,
            subscriptions: [lumoPlus, subscriptionOf(PLANS.DRIVE, CYCLE.MONTHLY)],
        });

        expect(renderedBanners()).toEqual([
            { banner: 'DrivePlusExtendSubscription', subscription: 'drive2022-1', upsells: 'drive2022' },
            { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
            { banner: 'UnlimitedBannerPlain', subscription: 'drive2022-1', upsells: '' },
        ]);
    });

    describe('checks that read every subscription', () => {
        it('hides the Workspace banner on the Meet dashboard when Workspace is refused', async () => {
            await renderSection({
                app: APPS.PROTONMEET,
                user: paidAdmin,
                subscriptions: [lumoPlus, unlimitedYearly],
            });

            expect(renderedBanners()).toEqual([{ banner: 'MeetAddonBanner', subscription: 'none', upsells: '' }]);
        });

        it('shows no Meet rows when one of the subscriptions is a business plan', async () => {
            await renderSection({
                app: APPS.PROTONMEET,
                user: paidAdmin,
                subscriptions: [lumoPlus, mailProfessional],
            });

            expect(renderedBanners()).toEqual([]);
        });

        it('offers 24 months when VPN Plus is not the first subscription', async () => {
            await renderSection({
                app: APPS.PROTONACCOUNT,
                user: paidAdmin,
                subscriptions: [lumoPlus, vpnPlusYearly],
            });

            expect(
                screen
                    .getAllByTestId('upsell-banner')
                    .find((element) => element.dataset.banner === 'UnlimitedBannerGradient')?.dataset['24Months']
            ).toBe('true');
        });
    });

    describe('with LumoMultiSubscriptions off', () => {
        it('shows Lumo Plus on the Mail dashboard no Mail Plus upsell', async () => {
            mockUseFlag().mockImplementation(() => false);

            await renderSection({ app: APPS.PROTONMAIL, user: paidAdmin, subscriptions: [lumoPlus] });

            expect(renderedBanners()).toEqual([]);
        });
    });

    describe('with the Visionary upsell on', () => {
        beforeEach(() => {
            mockUseFlag().mockImplementation(
                (name) => name === 'LumoMultiSubscriptions' || name === 'VpnDashboardVisionaryUpsell'
            );
        });

        it('shows VPN Plus yearly the Visionary cards', async () => {
            await renderSection({ app: APPS.PROTONVPN_SETTINGS, user: paidAdmin, subscriptions: [vpnPlusYearly] });

            expect(renderedBanners()).toEqual([
                { banner: 'VisionaryUpsellCards', subscription: 'vpn2024-12', upsells: '' },
                { banner: 'VPNB2BBanner', subscription: 'none', upsells: '' },
            ]);
        });

        it('shows Lumo Plus + VPN Plus yearly no Visionary cards, which need a single subscription', async () => {
            await renderSection({
                app: APPS.PROTONVPN_SETTINGS,
                user: paidAdmin,
                subscriptions: [lumoPlus, vpnPlusYearly],
            });

            expect(renderedBanners()).toEqual([
                { banner: 'UnlimitedBannerGradient', subscription: 'vpn2024-12', upsells: 'bundle2022' },
                { banner: 'MeetAddonBanner', subscription: 'none', upsells: '' },
            ]);
        });
    });
});
