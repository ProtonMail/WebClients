import { render, screen } from '@testing-library/react';

import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useUser } from '@proton/account/user/hooks';
import useFeature from '@proton/features/useFeature';
import { PLANS } from '@proton/payments/core/constants';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import {
    type CataloguedPlan,
    buildOrgAndUserEntitlementChecks,
} from '@proton/payments/testing/prodCatalogGrantsForTesting';
import { organizationMember } from '@proton/payments/testing/usersWhoCannotReadSubscriptions';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import AliasPromotionSection from './AliasPromotionSection';

vi.mock('@proton/account/user/hooks', () => ({
    useUser: vi.fn(),
}));

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementChecksForOrgAndUser: vi.fn(),
}));

vi.mock('@proton/features/useFeature', () => ({
    __esModule: true,
    default: vi.fn(),
}));

const passDownloadUrl = 'https://proton.me/pass/download';

const renderSection = ({
    subscriptionPlans,
    user = {},
    viewer,
}: {
    subscriptionPlans: CataloguedPlan[];
    user?: Partial<UserModel>;
    viewer?: typeof organizationMember;
}) => {
    vi.mocked(useUser).mockReturnValue([{ hasPaidMail: false, hasPaidPass: false, ...user } as UserModel, false]);
    vi.mocked(useAllSubscriptions).mockReturnValue([
        viewer ? [] : subscriptionPlans.map((plan) => buildSubscription(plan)),
        false,
    ]);
    vi.mocked(useEntitlementChecksForOrgAndUser).mockReturnValue([
        buildOrgAndUserEntitlementChecks({ subscriptionPlans, ...viewer }),
        false,
    ]);
    render(<AliasPromotionSection />);
};

const getPassLinkHref = () => screen.queryByRole('link', { name: 'Try Proton Pass' })?.getAttribute('href');

describe('AliasPromotionSection', () => {
    beforeEach(() => {
        vi.mocked(useFeature).mockReturnValue({
            feature: { Value: true },
            loading: false,
            update: vi.fn(),
        } as unknown as ReturnType<typeof useFeature>);
    });

    it('promotes unlimited aliases to a Mail Plus subscriber', () => {
        renderSection({ subscriptionPlans: [PLANS.MAIL], user: { hasPaidMail: true } });

        expect(screen.getByRole('heading', { name: 'Get unlimited aliases!' })).toBeInTheDocument();
        expect(getPassLinkHref()).toBe(passDownloadUrl);
    });

    it('promotes free aliases to a subscriber without paid Mail', () => {
        renderSection({ subscriptionPlans: [PLANS.VPN2024] });

        expect(screen.getByRole('heading', { name: 'Get 10 aliases for free!' })).toBeInTheDocument();
        expect(getPassLinkHref()).toBe(passDownloadUrl);
    });

    it('promotes unlimited aliases to a Mail Plus and Lumo Plus subscriber', () => {
        renderSection({ subscriptionPlans: [PLANS.LUMO, PLANS.MAIL], user: { hasPaidMail: true } });

        expect(screen.getByRole('heading', { name: 'Get unlimited aliases!' })).toBeInTheDocument();
        expect(getPassLinkHref()).toBe(passDownloadUrl);
    });

    it('hides the promotion from free users', () => {
        renderSection({ subscriptionPlans: [] });

        expect(getPassLinkHref()).toBeUndefined();
    });

    it('hides the promotion from members who cannot read the subscription', () => {
        renderSection({ subscriptionPlans: [PLANS.FAMILY], user: { hasPaidMail: true }, viewer: organizationMember });

        expect(getPassLinkHref()).toBeUndefined();
    });

    it('hides the promotion from users who already pay for Pass', () => {
        renderSection({ subscriptionPlans: [PLANS.BUNDLE], user: { hasPaidMail: true, hasPaidPass: true } });

        expect(getPassLinkHref()).toBeUndefined();
    });

    it.each([PLANS.MAIL_PRO, PLANS.BUNDLE_PRO_2024, PLANS.VPN_BUSINESS] as const)(
        'hides the promotion from business plan %s',
        (plan) => {
            renderSection({ subscriptionPlans: [plan] });

            expect(getPassLinkHref()).toBeUndefined();
        }
    );

    it('hides the promotion when the feature is turned off', () => {
        vi.mocked(useFeature).mockReturnValue({
            feature: { Value: false },
            loading: false,
            update: vi.fn(),
        } as unknown as ReturnType<typeof useFeature>);

        renderSection({ subscriptionPlans: [PLANS.MAIL], user: { hasPaidMail: true } });

        expect(getPassLinkHref()).toBeUndefined();
    });
});
