import { act, screen } from '@testing-library/react';
import { addDays, getUnixTime } from 'date-fns';
import type { Mock } from 'vitest';

import { useEntitlementCatalog } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { getModelState } from '@proton/account/testing/getModelState';
import { getOrgPermissions } from '@proton/account/userPermissions';
import { FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { getSubscriptionState } from '@proton/payments/testing/redux-state';
import { APPS, ORGANIZATION_FLAGS, USER_ROLES } from '@proton/shared/lib/constants';
import { type UserModel, UserType } from '@proton/shared/lib/interfaces/User';
import type { Permission } from '@proton/shared/lib/interfaces/UserPermission';
import { Renew } from '@proton/shared/lib/payments/subscription/constants';
import { buildUser } from '@proton/shared/testing/buildUser';

import { renderWithProviders } from '../../testing/renderWithProviders';
import TrialTopBanner from './TrialTopBanner';
import { OPEN_TRIAL_CANCELED_MODAL } from './constants';

vi.mock('@proton/account/entitlementCatalog/hooks', async () => ({
    ...(await vi.importActual('@proton/account/entitlementCatalog/hooks')),
    useEntitlementCatalog: vi.fn(),
}));

vi.mock('@proton/account/paymentMethods/hooks', async () => ({
    ...(await vi.importActual('@proton/account/paymentMethods/hooks')),
    usePaymentMethods: vi.fn(),
}));

vi.mock('@proton/account/organization/hooks', async () => ({
    ...(await vi.importActual('@proton/account/organization/hooks')),
    useOrganization: vi.fn(),
}));

vi.mock('./TrialCanceledModal', () => ({
    __esModule: true,
    default: () => <div data-testid="trial-canceled-modal" />,
}));

describe('TrialTopBanner', () => {
    const inThreeDays = () => getUnixTime(addDays(new Date(), 3));

    const inTenDays = () => getUnixTime(addDays(new Date(), 10));

    const buildB2BTrial = (plan: PLANS, ID: string, PeriodEnd = inThreeDays()) =>
        buildSubscription(plan, { ID, IsTrial: true, PeriodEnd });

    const buildPaidMail = () => buildSubscription(PLANS.MAIL, { ID: 'paid-mail', IsTrial: false });

    const withSecondary = (first: Subscription, ...secondary: Subscription[]): Subscription => ({
        ...first,
        SecondarySubscriptions: secondary,
    });

    const getUserPermissionsState = (granted: Permission[]) =>
        getModelState({
            Roles: [],
            Permissions: granted,
            ShowAdminRolesUI: false,
            permissions: getOrgPermissions(granted, false),
            role: USER_ROLES.ADMIN_ROLE,
            canReadDomains: false,
            canReadMembers: false,
            isOrganizationOwner: false,
        });

    const renderBanner = (
        subscription: Subscription,
        granted: Permission[] = ['payment.billing.update'],
        userType = UserType.EXTERNAL
    ) =>
        renderWithProviders(<TrialTopBanner app={APPS.PROTONMAIL} />, {
            preloadedState: {
                user: getModelState(buildUser({ Type: userType }) as UserModel),
                subscription: getSubscriptionState(subscription),
                userPermissions: getUserPermissionsState(granted),
            },
        });

    const openTrialCanceledModal = () => {
        act(() => {
            document.dispatchEvent(new CustomEvent(OPEN_TRIAL_CANCELED_MODAL));
        });
    };

    beforeEach(() => {
        vi.clearAllMocks();
        (usePaymentMethods as Mock).mockReturnValue([[], false]);
        (useOrganization as Mock).mockReturnValue([{ Flags: ORGANIZATION_FLAGS.PASS_ONLY }, false]);
        (useEntitlementCatalog as Mock).mockReturnValue([
            buildEntitlementCatalog({
                [PLANS.BUNDLE_PRO_2024]: [EntitlementName.Business],
                [PLANS.MAIL_PRO]: [EntitlementName.Business],
                [PLANS.PASS_BUSINESS]: [EntitlementName.Business],
                [PLANS.MAIL]: [],
            }),
            false,
        ]);
    });

    it('renders the B2B trial banner once the entitlement catalog is loaded', () => {
        renderBanner(buildB2BTrial(PLANS.BUNDLE_PRO_2024, 'b2b-trial'));

        expect(screen.getByRole('link', { name: 'Add a payment method' })).toHaveAttribute(
            'href',
            '/dashboard#payment-methods'
        );
    });

    it('renders no banner for a User Admin, who cannot update the billing', () => {
        const { container } = renderBanner(buildB2BTrial(PLANS.BUNDLE_PRO_2024, 'b2b-trial'), ['account.user.read']);

        expect(container).toBeEmptyDOMElement();
    });

    it('renders no banner while the entitlement catalog is loading', () => {
        (useEntitlementCatalog as Mock).mockReturnValue([undefined, true]);

        const { container } = renderBanner(buildB2BTrial(PLANS.BUNDLE_PRO_2024, 'b2b-trial'));

        expect(container).toBeEmptyDOMElement();
    });

    it('renders the trial banner of the second subscription when the first one is paid without a trial', () => {
        renderBanner(withSecondary(buildPaidMail(), buildB2BTrial(PLANS.BUNDLE_PRO_2024, 'b2b-trial')));

        expect(screen.getAllByRole('link', { name: 'Add a payment method' })).toHaveLength(1);
        expect(screen.getByText(/left in your trial/)).toHaveTextContent(
            '3 days left in your trial. Add a payment method to avoid losing access. Learn more'
        );
    });

    it.each([
        { name: 'listed second', first: 'later', second: 'sooner' },
        { name: 'listed first', first: 'sooner', second: 'later' },
    ] as const)(
        'renders only the banner of the trial that ends soonest ($name) and one canceled modal',
        ({ first, second }) => {
            const trials = {
                later: buildB2BTrial(PLANS.BUNDLE_PRO_2024, 'b2b-trial-later', inTenDays()),
                sooner: buildB2BTrial(PLANS.MAIL_PRO, 'b2b-trial-sooner', inThreeDays()),
            };

            renderBanner(withSecondary(trials[first], trials[second]));

            expect(screen.getAllByRole('link', { name: 'Add a payment method' })).toHaveLength(1);
            expect(screen.getByText(/left in your trial/)).toHaveTextContent(
                '3 days left in your trial. Add a payment method to avoid losing access. Learn more'
            );

            openTrialCanceledModal();

            expect(screen.getAllByTestId('trial-canceled-modal')).toHaveLength(1);
        }
    );

    it('renders no banner for a paid subscription without a trial but still listens for the trial canceled event', () => {
        renderBanner(buildPaidMail());

        expect(screen.queryByRole('link', { name: 'Add a payment method' })).not.toBeInTheDocument();
        expect(screen.queryByText(/trial/)).not.toBeInTheDocument();

        openTrialCanceledModal();

        expect(screen.getAllByTestId('trial-canceled-modal')).toHaveLength(1);
    });

    describe('trial with auto-renew disabled', () => {
        const withRenewDisabled = (subscription: Subscription): Subscription => ({
            ...subscription,
            Renew: Renew.Disabled,
        });

        it('renders no banner for a cancelled trial of another plan', () => {
            renderBanner(withRenewDisabled(buildB2BTrial(PLANS.BUNDLE_PRO_2024, 'b2b-trial')));

            expect(screen.queryByText(/trial/)).not.toBeInTheDocument();
        });

        it('renders the Pass banner on the auto-assigned Pass Professional trial', () => {
            renderBanner(withRenewDisabled(buildB2BTrial(PLANS.PASS_BUSINESS, 'pass-trial')));

            expect(screen.getByText(/Your access will soon get restricted/)).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'downgrade to Pass Basic' })).toBeInTheDocument();
        });

        it('renders no Pass banner on a cancelled Pass Professional trial of an organization that is not Pass-only', () => {
            (useOrganization as Mock).mockReturnValue([{ Flags: 0 }, false]);

            renderBanner(withRenewDisabled(buildB2BTrial(PLANS.PASS_BUSINESS, 'pass-trial')));

            expect(screen.queryByText(/Your access will soon get restricted/)).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'downgrade to Pass Basic' })).not.toBeInTheDocument();
        });

        it('renders no Pass banner on a cancelled Pass Professional trial of an account with a Proton address', () => {
            renderBanner(
                withRenewDisabled(buildB2BTrial(PLANS.PASS_BUSINESS, 'pass-trial')),
                ['payment.billing.update'],
                UserType.PROTON
            );

            expect(screen.queryByText(/Your access will soon get restricted/)).not.toBeInTheDocument();
            expect(screen.queryByRole('button', { name: 'downgrade to Pass Basic' })).not.toBeInTheDocument();
        });

        it('renders no banner on a cancelled Pass Professional trial with a payment method', () => {
            (usePaymentMethods as Mock).mockReturnValue([[{ ID: 'card' }], false]);

            renderBanner(withRenewDisabled(buildB2BTrial(PLANS.PASS_BUSINESS, 'pass-trial')));

            expect(screen.queryByText(/Your access will soon get restricted/)).not.toBeInTheDocument();
        });
    });

    it('renders nothing and does not listen for the trial canceled event for a free user', () => {
        const { container } = renderBanner(FREE_SUBSCRIPTION as unknown as Subscription);

        openTrialCanceledModal();

        expect(container).toBeEmptyDOMElement();
    });
});
