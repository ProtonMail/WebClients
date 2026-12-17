import { fireEvent, render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import {
    useEntitlementCatalog,
    useEntitlementCatalogWhen,
    useEntitlementChecksForOrgAndUser,
} from '@proton/account/entitlementCatalog/hooks';
import { useSubscription } from '@proton/account/subscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import {
    useSubscriptionModal,
    useSubscriptionModalRaw,
} from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { getUnreadableSubscriptionsReason } from '@proton/payments/core/entitlements/unreadable-subscriptions';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import {
    buildLumoSubscription,
    multiSubscriptionTestCatalog,
} from '@proton/payments/testing/buildMultiSubscriptionContext';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import {
    type CataloguedPlan,
    buildOrgAndUserEntitlementChecks,
} from '@proton/payments/testing/prodCatalogGrantsForTesting';
import { regularAdmin } from '@proton/payments/testing/regularAdmin';
import { organizationMember } from '@proton/payments/testing/usersWhoCannotReadSubscriptions';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import { buildUser } from '@proton/shared/testing/buildUser';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import DriveDownloadAndInfoSection from './drive/DriveDownloadAndInfoSection/DriveDownloadAndInfoSection';
import { MailDownloadAndInfoSection } from './mail/MailDownloadAndInfoSection/MailDownloadAndInfoSection';
import MeetDownloadAndInfoSection from './meet/MeetDownloadAndInfoSection/MeetDownloadAndInfoSection';
import PassDownloadAndInfoSection from './pass/PassDownloadAndInfoSection/PassDownloadAndInfoSection';

vi.mock('@proton/account/allSubscriptions/hooks', () => ({ useAllSubscriptions: vi.fn() }));
vi.mock('@proton/account/subscription/hooks', () => ({ useSubscription: vi.fn() }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementCatalog: vi.fn(),
    useEntitlementCatalogWhen: vi.fn(),
    useEntitlementChecksForOrgAndUser: vi.fn(),
}));
vi.mock('@proton/account/user/hooks', () => ({ useUser: vi.fn() }));
vi.mock('@proton/payments-hooks/ui/hooks/usePreferredPlansMap', () => ({
    usePreferredPlansMap: () => ({ plansMap: {}, plansMapLoading: false }),
}));
vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({
    useSubscriptionModal: vi.fn(),
    useSubscriptionModalRaw: vi.fn(),
}));
vi.mock('./mail/MailDownloadAndInfoSection/MailDownloadSection/MailDownloadSection', () => ({ default: () => null }));
vi.mock('./drive/DriveDownloadAndInfoSection/DriveDownloadSection/DriveDownloadSection', () => ({
    default: () => null,
}));
vi.mock('./pass/PassDownloadAndInfoSection/PassDownloadSection/PassDownloadSection', () => ({ default: () => null }));
vi.mock('./meet/MeetDownloadAndInfoSection/MeetDownloadSection/MeetDownloadSection', () => ({ default: () => null }));

const openSubscriptionModal = vi.fn();
const webLumoPlus = 'web Lumo Plus';

type AccountPlan = CataloguedPlan | typeof webLumoPlus;

const buildAccountSubscription = (plan: AccountPlan, index: number): Subscription =>
    plan === webLumoPlus
        ? buildLumoSubscription(PLANS.LUMO, { ID: `subscription-${index}` })
        : buildSubscription(plan, { ID: `subscription-${index}` });

const mockAccount = ({
    subscriptionPlans,
    user = regularAdmin.user,
    organization = regularAdmin.organization,
    isFree = subscriptionPlans.length === 0,
    hasPassLifetime = false,
}: {
    subscriptionPlans: AccountPlan[];
    user?: Pick<UserModel, 'Role'>;
    organization?: typeof regularAdmin.organization;
    isFree?: boolean;
    hasPassLifetime?: boolean;
}) => {
    const canReadSubscriptions = getUnreadableSubscriptionsReason({ user, organization }) === undefined;
    const readableSubscriptions = canReadSubscriptions ? subscriptionPlans.map(buildAccountSubscription) : [];
    const [first, ...others] = readableSubscriptions;

    vi.mocked(useUser).mockReturnValue([buildUser({ ...user, isFree, canPay: true, hasPassLifetime }), false]);
    vi.mocked(useAllSubscriptions).mockReturnValue([readableSubscriptions, false]);
    vi.mocked(useSubscription).mockReturnValue([
        first ? { ...first, SecondarySubscriptions: others } : undefined,
        false,
    ] as ReturnType<typeof useSubscription>);
    vi.mocked(useEntitlementChecksForOrgAndUser).mockReturnValue([
        buildOrgAndUserEntitlementChecks({
            subscriptionPlans: subscriptionPlans.map((plan) => (plan === webLumoPlus ? PLANS.LUMO : plan)),
            user,
            organization,
        }),
        false,
    ]);
};

const getSubtitle = (container: HTMLElement) =>
    container.querySelector('.DashboardGrid-SectionSubtitle')?.textContent ?? null;

const clickUpgrade = () => fireEvent.click(screen.getByTestId('cta:upgrade-plan'));

const expectCheckoutFor = (plan: PLANS) =>
    expect(openSubscriptionModal).toHaveBeenCalledWith(
        expect.objectContaining({ step: SUBSCRIPTION_STEPS.CHECKOUT, plan })
    );

const mailPlusSubtitle = 'Get access to the desktop app with Mail Plus. Upgrade';
const mailAppsSubtitle = 'Enjoy fast, seamless access to your emails with our dedicated apps.';
const inboxCardWithMailPlus = 'Easily manage your inbox with Mail Plus';
const inboxCardIncluded = 'Easily manage your inbox';

const driveUnlimitedSubtitle = 'Get 500 GB storage for your files, photos and documents with Proton Unlimited. Upgrade';
const driveIncludedSubtitle = 'Manage files across devices on Windows, Mac, Android, and iOS.';
const photosCard = 'Keep your photos out of AI training';
const photosUpsellDescription = 'Get enough storage for over 40,000 photos.';
const photosIncludedDescription = 'Backup, organize, and securely share a lifetime of memories.';

const passPlusSubtitle = 'Strengthen your security on all your devices with Pass Plus. Upgrade';
const passIncludedSubtitle = 'Get the app on all your devices and enjoy safe, seamless access anywhere.';

const meetBusinessSubtitle = 'Get unlimited meetings on all your devices with Meet Professional. Upgrade';

const setLumoMultiSubscriptions = (enabled: boolean) =>
    mockUseFlag().mockImplementation((name) => name === 'LumoMultiSubscriptions' && enabled);

describe('dashboard download and Get more upsells', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(useEntitlementCatalog).mockReturnValue([multiSubscriptionTestCatalog, false]);
        vi.mocked(useEntitlementCatalogWhen).mockReturnValue({
            entitlementCatalog: multiSubscriptionTestCatalog,
            isLoading: false,
        });
        vi.mocked(useSubscriptionModal).mockReturnValue([openSubscriptionModal, false, true]);
        vi.mocked(useSubscriptionModalRaw).mockReturnValue(openSubscriptionModal);
        setLumoMultiSubscriptions(true);
    });

    describe('Mail', () => {
        it.each([
            ['a free user', [], mailPlusSubtitle, inboxCardWithMailPlus],
            ['web Lumo Plus', [webLumoPlus], mailPlusSubtitle, inboxCardWithMailPlus],
            ['Pass Plus, whom Mail Plus would replace', [PLANS.PASS], mailAppsSubtitle, inboxCardWithMailPlus],
            ['Mail Plus', [PLANS.MAIL], mailAppsSubtitle, inboxCardIncluded],
            ['Mail Plus and web Lumo Plus', [PLANS.MAIL, webLumoPlus], mailAppsSubtitle, inboxCardIncluded],
        ] as const)('shows %s the subtitle and inbox card for it', (_, subscriptionPlans, subtitle, inboxCard) => {
            mockAccount({ subscriptionPlans: [...subscriptionPlans] });

            const { container } = render(<MailDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(subtitle);
            expect(screen.getByLabelText(inboxCard)).toBeInTheDocument();
        });

        it('opens the Mail Plus checkout from the subtitle', () => {
            mockAccount({ subscriptionPlans: [webLumoPlus] });
            render(<MailDownloadAndInfoSection />);

            clickUpgrade();

            expectCheckoutFor(PLANS.MAIL);
        });

        it('tells a Family member that the inbox features are included, without the upsell', () => {
            mockAccount({ subscriptionPlans: [PLANS.FAMILY], ...organizationMember, isFree: false });

            const { container } = render(<MailDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(mailAppsSubtitle);
            expect(screen.getByLabelText(inboxCardIncluded).textContent).toContain(
                'Auto-delete, snooze, and email scheduling are included in your subscription.'
            );
        });
    });

    describe('Drive', () => {
        it.each([['a free user', []]] as const)('offers %s Proton Unlimited and Drive Plus', (_, subscriptionPlans) => {
            mockAccount({ subscriptionPlans: [...subscriptionPlans] });

            const { container } = render(<DriveDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(driveUnlimitedSubtitle);
            expect(screen.getByText(photosUpsellDescription)).toBeInTheDocument();
            expect(screen.getByLabelText(photosCard).textContent).toContain(PLAN_NAMES[PLANS.DRIVE]);

            clickUpgrade();
            fireEvent.click(screen.getByLabelText(photosCard));

            expect(openSubscriptionModal).toHaveBeenCalledTimes(2);
            expect(openSubscriptionModal).toHaveBeenNthCalledWith(1, expect.objectContaining({ plan: PLANS.BUNDLE }));
            expect(openSubscriptionModal).toHaveBeenNthCalledWith(2, expect.objectContaining({ plan: PLANS.DRIVE }));
        });

        it.each([
            ['Mail Plus', [PLANS.MAIL]],
            ['Mail Plus and web Lumo Plus', [PLANS.MAIL, webLumoPlus]],
        ] as const)('offers %s Proton Unlimited, but not Drive Plus, which would drop Mail', (_, subscriptionPlans) => {
            mockAccount({ subscriptionPlans: [...subscriptionPlans] });

            const { container } = render(<DriveDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(driveUnlimitedSubtitle);
            expect(screen.getByText(photosIncludedDescription)).toBeInTheDocument();
            expect(screen.getByLabelText(photosCard).textContent).not.toContain(PLAN_NAMES[PLANS.DRIVE]);
        });

        it.each([
            ['Drive Plus', [PLANS.DRIVE], {}],
            ['Proton Unlimited', [PLANS.BUNDLE], {}],
            ['Mail Plus and Pass Plus', [PLANS.MAIL, PLANS.PASS], {}],
            ['a Family member', [PLANS.FAMILY], { ...organizationMember, isFree: false }],
        ] as const)('offers %s nothing', (_, subscriptionPlans, account) => {
            mockAccount({ subscriptionPlans: [...subscriptionPlans], ...account });

            const { container } = render(<DriveDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(driveIncludedSubtitle);
            expect(screen.getByText(photosIncludedDescription)).toBeInTheDocument();
            expect(screen.getByLabelText(photosCard).textContent).not.toContain(PLAN_NAMES[PLANS.DRIVE]);

            fireEvent.click(screen.getByLabelText(photosCard));

            expect(openSubscriptionModal).not.toHaveBeenCalled();
        });

        it('offers web Lumo Plus nothing while LumoMultiSubscriptions is off, because Proton Unlimited would replace Lumo Plus', () => {
            setLumoMultiSubscriptions(false);
            mockAccount({ subscriptionPlans: [webLumoPlus] });

            const { container } = render(<DriveDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(driveIncludedSubtitle);
            expect(screen.getByText(photosIncludedDescription)).toBeInTheDocument();
        });

        it('offers web Lumo Plus Proton Unlimited and Drive Plus next to Lumo Plus', () => {
            mockAccount({ subscriptionPlans: [webLumoPlus] });

            const { container } = render(<DriveDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(driveUnlimitedSubtitle);
            expect(screen.getByLabelText(photosCard).textContent).toContain(PLAN_NAMES[PLANS.DRIVE]);
        });
    });

    describe('Pass', () => {
        it.each([
            ['a free user', []],
            ['web Lumo Plus', [webLumoPlus]],
        ] as const)('offers %s Pass Plus', (_, subscriptionPlans) => {
            mockAccount({ subscriptionPlans: [...subscriptionPlans] });

            const { container } = render(<PassDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(passPlusSubtitle);

            clickUpgrade();

            expectCheckoutFor(PLANS.PASS);
        });

        it.each([
            ['Pass Plus', { subscriptionPlans: [PLANS.PASS] }],
            ['VPN Plus, whom Pass Plus would replace', { subscriptionPlans: [PLANS.VPN2024] }],
            ['a Pass lifetime user', { subscriptionPlans: [], isFree: true, hasPassLifetime: true }],
        ] as const)('offers %s nothing', (_, account) => {
            mockAccount({ ...account, subscriptionPlans: [...account.subscriptionPlans] });

            const { container } = render(<PassDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(passIncludedSubtitle);
            expect(screen.queryByTestId('cta:upgrade-plan')).not.toBeInTheDocument();
        });
    });

    describe('Meet', () => {
        it.each([['a free user', []]] as const)('offers %s Meet Professional', (_, subscriptionPlans) => {
            mockAccount({ subscriptionPlans: [...subscriptionPlans] });

            const { container } = render(<MeetDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBe(meetBusinessSubtitle);

            clickUpgrade();

            expectCheckoutFor(PLANS.MEET_BUSINESS);
        });

        it.each([
            ['a Duo admin', [PLANS.DUO]],
            ['Mail Plus, whom Meet Professional would replace', [PLANS.MAIL]],
            ['Proton Unlimited, whom Meet Professional would replace', [PLANS.BUNDLE]],
            ['web Lumo Plus', [webLumoPlus]],
            ['Meet Professional', [PLANS.MEET_BUSINESS]],
            ['Visionary', [PLANS.VISIONARY]],
        ] as const)('offers %s nothing', (_, subscriptionPlans) => {
            mockAccount({ subscriptionPlans: [...subscriptionPlans] });

            const { container } = render(<MeetDownloadAndInfoSection />);

            expect(getSubtitle(container)).toBeNull();
        });
    });
});
