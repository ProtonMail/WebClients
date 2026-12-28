import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import type { MockedFunction } from 'vitest';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useAllEntitlements } from '@proton/account/entitlements/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { getModelState } from '@proton/account/testing/getModelState';
import { useUser } from '@proton/account/user/hooks';
import { useGetUserInvitations, useUserInvitations } from '@proton/account/userInvitations/hooks';
import { useCache } from '@proton/app-context/useCache';
import { useConfig } from '@proton/app-context/useConfig';
import { useCalendars } from '@proton/calendar/calendars/hooks';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import { buildPreloadedState } from '@proton/components/testing/buildPreloadedState';
import { renderWithProviders } from '@proton/components/testing/renderWithProviders';
import {
    addresses,
    calendars,
    organization,
    pendingInvite,
    subscriptionBundle,
    user,
} from '@proton/components/testing/subscriptionData';
import useFeature from '@proton/features/useFeature';
import { CYCLE, FREE_SUBSCRIPTION, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import { EntitlementType } from '@proton/payments/core/entitlements/interface';
import type { Subscription } from '@proton/payments/core/subscription/interface';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { prodCatalogGrantsForTesting } from '@proton/payments/testing/prodCatalogGrantsForTesting';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS, ORGANIZATION_STATE, USER_ROLES } from '@proton/shared/lib/constants';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import YourPlanSection from './YourPlanSection';

vi.mock('@proton/app-context/useConfig');
const mockUseConfig = useConfig as MockedFunction<any>;
mockUseConfig.mockReturnValue({ APP_NAME: APPS.PROTONMAIL });

const { mockBilling } = vi.hoisted(() => ({ mockBilling: vi.fn() }));
vi.mock('@proton/account/userPermissions/hooks', () => ({ useCanUpdateBilling: mockBilling }));
vi.mock('@proton/account/user/hooks');
const mockUseUser = useUser as MockedFunction<any>;

vi.mock('@proton/account/addresses/hooks');
const mockUseAddresses = useAddresses as MockedFunction<any>;
mockUseAddresses.mockReturnValue([addresses, false]);

vi.mock('@proton/calendar/calendars/hooks');
const mockUseCalendars = useCalendars as MockedFunction<any>;
mockUseCalendars.mockReturnValue([calendars, false]);

vi.mock('@proton/account/organization/hooks');
const mockUseOrganization = useOrganization as MockedFunction<any>;
mockUseOrganization.mockReturnValue([[], false]);

vi.mock('@proton/account/userInvitations/hooks');
const mockUsePendingUserInvitations = useUserInvitations as MockedFunction<any>;
mockUsePendingUserInvitations.mockReturnValue([[], false]);
const mockUseGetPendingUserInvitations = useGetUserInvitations as MockedFunction<any>;
mockUseGetPendingUserInvitations.mockReturnValue(async () => []);

vi.mock('@proton/components/hooks/useLoad');

const { mockOpenSubscriptionModal } = vi.hoisted(() => ({ mockOpenSubscriptionModal: vi.fn() }));
vi.mock('@proton/payments-hooks/subscription/subscriptionModalContext', () => ({
    __esModule: true,
    useSubscriptionModal: () => [mockOpenSubscriptionModal],
    useSubscriptionModalRaw: () => mockOpenSubscriptionModal,
}));

vi.mock('@proton/features/useFeature');
const mockUseFeature = useFeature as MockedFunction<any>;
mockUseFeature.mockReturnValue({ feature: { Value: true } });

vi.mock('@proton/app-context/useCache');
const mockUseCache = useCache as MockedFunction<any>;
mockUseCache.mockReturnValue({ get: vi.fn(), delete: vi.fn() });

vi.mock('@proton/account/entitlements/hooks', () => ({
    useAllEntitlements: vi.fn(),
}));
const mockUseAllEntitlements = useAllEntitlements as MockedFunction<any>;
mockUseAllEntitlements.mockReturnValue([undefined, false]);

vi.mock('@proton/components/hooks/useActiveBreakpoint');
const mockUseActiveBreakpoint = useActiveBreakpoint as MockedFunction<any>;
mockUseActiveBreakpoint.mockReturnValue({ viewportWidth: { '<=small': false } });

// Mock duo flag to true
mockUseFlag().mockImplementation(() => {
    return true;
});

describe('YourPlanSection', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        mockBilling.mockReturnValue([true, false]);

        mockUseUser.mockReturnValue([user, false]);
        mockUsePendingUserInvitations.mockReturnValue([[], false]);
        mockUseOrganization.mockReturnValue([{}, false]);
        mockUseAllEntitlements.mockReturnValue([undefined, false]);
    });

    afterEach(() => {
        mockUseUser.mockRestore();
        mockUsePendingUserInvitations.mockRestore();
        mockUseOrganization.mockRestore();
        mockUseAllEntitlements.mockRestore();
    });

    it.each([true, false])('shows a read-only admin panel with billing loading=%s', async (loading) => {
        mockBilling.mockReturnValue([false, loading]);
        mockUseOrganization.mockReturnValue([organization, false]);
        mockUsePendingUserInvitations.mockReturnValue([[pendingInvite], false]);
        renderWithProviders(<YourPlanSection app={APPS.PROTONMAIL} />, {
            preloadedState: buildPreloadedState({ subscription: subscriptionBundle }),
        });

        const dashboard = await screen.findByTestId('dashboard-panels-container');
        expect(dashboard).toHaveClass('grid-column-3');
        expect(within(dashboard).getByTestId('plan-name')).toHaveTextContent('Proton Unlimited');
        expect(within(dashboard).getByText("Your account's usage")).toBeInTheDocument();
        expect(within(dashboard).getByText('View invitation')).toBeInTheDocument();
        expect(within(dashboard).queryByTestId('edit-billing-details')).not.toBeInTheDocument();
        expect(within(dashboard).queryByTestId('explore-other-plan')).not.toBeInTheDocument();
        expect(within(dashboard).queryByTestId('upsell-cta')).not.toBeInTheDocument();
    });

    it.each([
        { canUpdateBilling: false, subscription: FREE_SUBSCRIPTION as unknown as Subscription },
        { canUpdateBilling: true, subscription: subscriptionBundle },
    ])(
        'hides the subscription panel and upsells for a member with billing access=$canUpdateBilling',
        async ({ canUpdateBilling, subscription }) => {
            mockUseUser.mockReturnValue([
                { ...user, Role: USER_ROLES.MEMBER_ROLE, isAdmin: false, isMember: true, canPay: false },
                false,
            ]);
            mockBilling.mockReturnValue([canUpdateBilling, false]);
            renderWithProviders(<YourPlanSection app={APPS.PROTONMAIL} />, {
                preloadedState: buildPreloadedState({ subscription }),
            });
            const dashboard = await screen.findByTestId('dashboard-panels-container');
            expect(within(dashboard).queryByTestId('current-plan')).not.toBeInTheDocument();
            expect(within(dashboard).queryAllByTestId('upsell-cta')).toHaveLength(0);
        }
    );

    describe('when user has no pending invite', () => {
        it('should only render subscription panel and upsell panels', async () => {
            const { getByTestId } = renderWithProviders(<YourPlanSection app={APPS.PROTONMAIL} />, {
                preloadedState: buildPreloadedState({
                    subscription: subscriptionBundle,
                }),
            });

            let dashboardPanelsContainer: HTMLElement;
            await waitFor(() => {
                dashboardPanelsContainer = getByTestId('dashboard-panels-container');
            });

            expect(dashboardPanelsContainer!.childNodes).toHaveLength(3);
            const [subscriptionPanel, , familyUpsell] = dashboardPanelsContainer!.childNodes;

            // Subscription Panel
            expect(subscriptionPanel).toBeTruthy();
            within(subscriptionPanel as HTMLElement).getByText('Proton Unlimited');
            within(subscriptionPanel as HTMLElement).getByText('Edit billing cycle');
            within(subscriptionPanel as HTMLElement).getByText('Explore other Proton plans');

            // Upsell Panel
            expect(familyUpsell).toBeTruthy();
            within(familyUpsell as HTMLElement).getByText('Proton Family');
            const upsellButton = within(familyUpsell as HTMLElement).getByTestId('upsell-cta');
            fireEvent.click(upsellButton);

            await waitFor(() => expect(mockOpenSubscriptionModal).toHaveBeenCalledTimes(1));
            expect(mockOpenSubscriptionModal).toHaveBeenCalledWith({
                cycle: CYCLE.YEARLY,
                plan: PLANS.FAMILY,
                step: SUBSCRIPTION_STEPS.CHECKOUT,
                disablePlanSelection: true,
            });
        });
    });

    describe('when user has pending invites', () => {
        it('should render subscription panel and pending invites, without upsells', async () => {
            mockUsePendingUserInvitations.mockReturnValue([[pendingInvite], false]);

            renderWithProviders(<YourPlanSection app={APPS.PROTONMAIL} />, {
                preloadedState: buildPreloadedState({
                    subscription: subscriptionBundle,
                }),
            });

            let dashboardPanelsContainer: HTMLElement;
            await waitFor(() => {
                dashboardPanelsContainer = screen.getByTestId('dashboard-panels-container');
            });

            await waitFor(() => {
                expect(dashboardPanelsContainer!.childNodes).toHaveLength(4);
            });
            const [subscriptionPanel] = dashboardPanelsContainer!.childNodes;
            const invitePanel = screen.getByTestId('pending-invitations-panel');

            // Subscription Panel
            expect(subscriptionPanel).toBeTruthy();
            within(subscriptionPanel as HTMLElement).getByText('Proton Unlimited');
            within(subscriptionPanel as HTMLElement).getByText('Edit billing cycle');
            within(subscriptionPanel as HTMLElement).getByText('Explore other Proton plans');

            // Invite Panel
            expect(invitePanel).toBeTruthy();
            within(invitePanel as HTMLElement).getByText('Pending invitation');
            within(invitePanel as HTMLElement).getByText('Invitation from Test Org');
            within(invitePanel as HTMLElement).getByText('View invitation');
        });
    });

    describe('[duo]', () => {
        it('should render subscription and upsells, including sentinel and excluding users', async () => {
            mockUseUser.mockReturnValue([
                { ...user, Role: USER_ROLES.FREE_ROLE, isAdmin: false, isFree: true, isPaid: false },
                false,
            ]);
            mockUseOrganization.mockReturnValue([{}]);

            const { getByTestId } = renderWithProviders(<YourPlanSection app={APPS.PROTONMAIL} />, {
                preloadedState: buildPreloadedState({ subscription: FREE_SUBSCRIPTION as unknown as Subscription }),
            });

            let dashboardPanelsContainer: HTMLElement;
            await waitFor(() => {
                dashboardPanelsContainer = getByTestId('dashboard-panels-container');
            });

            expect(dashboardPanelsContainer!.childNodes).toHaveLength(3);
            const [subscriptionPanel, mailPlusUpsell, unlimitedUpsell] = dashboardPanelsContainer!.childNodes;

            // Subscription Panel
            expect(subscriptionPanel).toBeTruthy();
            within(subscriptionPanel as HTMLElement).getByText('Free');
            within(subscriptionPanel as HTMLElement).getByTestId('explore-other-plan');

            // Upsell Panel
            expect(mailPlusUpsell).toBeTruthy();
            expect(within(mailPlusUpsell as HTMLElement).getByText('Mail Plus')).toBeInTheDocument();
            expect(unlimitedUpsell).toBeTruthy();
            expect(within(unlimitedUpsell as HTMLElement).getByText('Proton Unlimited')).toBeInTheDocument();

            // Sentinel should be there
            expect(
                within(subscriptionPanel as HTMLElement).queryByText('Proton Sentinel program')
            ).not.toBeInTheDocument();
            expect(
                within(mailPlusUpsell as HTMLElement).queryByText('Proton Sentinel program')
            ).not.toBeInTheDocument();
            expect(within(unlimitedUpsell as HTMLElement).getByText('Proton Sentinel program')).toBeInTheDocument();

            // Users should be there
            expect(within(subscriptionPanel as HTMLElement).queryByText(/user/)).not.toBeInTheDocument();
            expect(within(mailPlusUpsell as HTMLElement).queryByText(/user/)).not.toBeInTheDocument();
            expect(within(unlimitedUpsell as HTMLElement).queryByText(/user/)).not.toBeInTheDocument();
        });

        it('should render subscription and upsells, including sentinel and users', async () => {
            mockUseOrganization.mockReturnValue([{ PlanName: PLANS.DUO }]);
            mockUseAllEntitlements.mockReturnValue([
                {
                    OrganizationEntitlements: [
                        { Name: EntitlementName.Sentinel, Quantity: 1, Type: EntitlementType.Switch },
                    ],
                    UserEntitlements: [],
                    MemberEntitlements: [],
                },
                false,
            ]);

            const { getByTestId } = renderWithProviders(<YourPlanSection app={APPS.PROTONMAIL} />, {
                preloadedState: buildPreloadedState({
                    subscription: subscriptionBundle,
                }),
            });

            let dashboardPanelsContainer: HTMLElement;
            await waitFor(() => {
                dashboardPanelsContainer = getByTestId('dashboard-panels-container');
            });

            expect(dashboardPanelsContainer!.childNodes).toHaveLength(3);
            const [subscriptionPanel, duoUpsell, familyUpsell] = dashboardPanelsContainer!.childNodes;

            // Subscription Panel
            expect(subscriptionPanel).toBeTruthy();
            within(subscriptionPanel as HTMLElement).getByText('Proton Unlimited');

            // Upsell Panel
            expect(duoUpsell).toBeTruthy();
            expect(within(duoUpsell as HTMLElement).getByText('Proton Duo')).toBeInTheDocument();
            expect(familyUpsell).toBeTruthy();
            expect(within(familyUpsell as HTMLElement).getByText('Proton Family')).toBeInTheDocument();

            // Sentinel should be there
            expect(within(subscriptionPanel as HTMLElement).getByText('Proton Sentinel program')).toBeInTheDocument();
            expect(within(duoUpsell as HTMLElement).getByText('Proton Sentinel program')).toBeInTheDocument();
            expect(within(familyUpsell as HTMLElement).getByText('Proton Sentinel program')).toBeInTheDocument();

            // Users should be there
            expect(within(subscriptionPanel as HTMLElement).getByText('1 user')).toBeInTheDocument();
            expect(within(duoUpsell as HTMLElement).getByText('Up to 2 users')).toBeInTheDocument();
            expect(within(familyUpsell as HTMLElement).getByText('Up to 6 users')).toBeInTheDocument();
        });
    });

    describe('[business] when there is more than one user in organization', () => {
        it.skip('should render subscription, usage and upsells', async () => {
            mockUseOrganization.mockReturnValue([organization]);

            const { getByTestId } = renderWithProviders(<YourPlanSection app={APPS.PROTONMAIL} />, {
                preloadedState: buildPreloadedState(),
            });

            let dashboardPanelsContainer: HTMLElement;
            await waitFor(() => {
                dashboardPanelsContainer = getByTestId('dashboard-panels-container');
            });

            expect(dashboardPanelsContainer!.childNodes).toHaveLength(3);
            const [subscriptionPanel, usagePanel, upsellPanel] = dashboardPanelsContainer!.childNodes;

            // Subscription Panel
            expect(subscriptionPanel).toBeTruthy();
            within(subscriptionPanel as HTMLElement).getByText('Proton Pro');

            // Upsell Panel
            expect(upsellPanel).toBeTruthy();
            within(upsellPanel as HTMLElement).getByText('Workspace Standard');

            // Usage Panel
            expect(usagePanel).toBeTruthy();
            within(usagePanel as HTMLElement).getByText("Your account's usage");
        });

        it('should render subscription, upsells but not usage when organisation is locked', async () => {
            mockUseOrganization.mockReturnValue([{ ...organization, State: ORGANIZATION_STATE.DELINQUENT }]);

            const { getByTestId } = renderWithProviders(<YourPlanSection app={APPS.PROTONMAIL} />, {
                preloadedState: buildPreloadedState({
                    subscription: buildSubscription(PLANS.MAIL_PRO),
                }),
            });

            let dashboardPanelsContainer: HTMLElement;
            await waitFor(() => {
                dashboardPanelsContainer = getByTestId('dashboard-panels-container');
            });

            expect(dashboardPanelsContainer!.childNodes).toHaveLength(2);
            const [subscriptionPanel, upsellPanel] = dashboardPanelsContainer!.childNodes;

            // Subscription Panel
            expect(subscriptionPanel).toBeTruthy();
            within(subscriptionPanel as HTMLElement).getByText('Mail Essentials');

            // Upsell Panel
            expect(upsellPanel).toBeTruthy();
            within(upsellPanel as HTMLElement).getByText('Workspace Standard');
        });

        it('should render usage for Pass Professional', async () => {
            mockUseOrganization.mockReturnValue([organization, false]);

            renderWithProviders(<YourPlanSection app={APPS.PROTONPASS} />, {
                preloadedState: buildPreloadedState({
                    subscription: buildSubscription(PLANS.PASS_BUSINESS),
                }),
            });

            await screen.findByTestId('dashboard-panels-container');
            expect(screen.getByTestId('your-account-usage')).toBeInTheDocument();
        });

        it('should not render usage for Pass Basic', async () => {
            mockUseOrganization.mockReturnValue([organization, false]);

            renderWithProviders(<YourPlanSection app={APPS.PROTONPASS} />, {
                preloadedState: buildPreloadedState({
                    subscription: buildSubscription(PLANS.PASS_BASIC),
                }),
            });

            await screen.findByTestId('dashboard-panels-container');
            expect(screen.queryByTestId('your-account-usage')).not.toBeInTheDocument();
        });
    });

    describe('when the user holds a Mail Plus and a Lumo Plus subscription', () => {
        const mailPlusWithLumoPlus: Subscription = {
            ...buildSubscription(PLANS.MAIL, { ID: 'mail-plus' }),
            SecondarySubscriptions: [buildSubscription(PLANS.LUMO, { ID: 'lumo-plus' })],
        };

        const renderDashboard = async (app: APP_NAMES) => {
            renderWithProviders(<YourPlanSection app={app} />, {
                preloadedState: {
                    ...buildPreloadedState({ subscription: mailPlusWithLumoPlus }),
                    entitlementCatalog: getModelState(buildEntitlementCatalog(prodCatalogGrantsForTesting)),
                },
            });

            const dashboardPanelsContainer = await screen.findByTestId('dashboard-panels-container');
            return dashboardPanelsContainer.firstChild as HTMLElement;
        };

        it('shows Lumo Plus on the Lumo dashboard', async () => {
            const subscriptionPanel = await renderDashboard(APPS.PROTONLUMO);

            expect(within(subscriptionPanel).getByText('Lumo Plus')).toBeInTheDocument();
            expect(within(subscriptionPanel).queryByText('Mail Plus')).not.toBeInTheDocument();
        });

        it('edits the Lumo Plus billing cycle from the Lumo dashboard', async () => {
            const subscriptionPanel = await renderDashboard(APPS.PROTONLUMO);

            fireEvent.click(within(subscriptionPanel).getByTestId('edit-billing-details'));

            expect(mockOpenSubscriptionModal).toHaveBeenCalledWith(
                expect.objectContaining({ step: SUBSCRIPTION_STEPS.CHECKOUT, planIDs: { [PLANS.LUMO]: 1 } })
            );
        });

        it('edits the Mail Plus billing cycle from the Mail dashboard', async () => {
            const subscriptionPanel = await renderDashboard(APPS.PROTONMAIL);

            fireEvent.click(within(subscriptionPanel).getByTestId('edit-billing-details'));

            expect(mockOpenSubscriptionModal).toHaveBeenCalledWith(
                expect.objectContaining({ step: SUBSCRIPTION_STEPS.CHECKOUT, planIDs: { [PLANS.MAIL]: 1 } })
            );
        });

        it('upsells Unlimited with its one-user line, and neither Duo nor Family, which checkout refuses next to Lumo Plus', async () => {
            await renderDashboard(APPS.PROTONMAIL);

            const dashboard = screen.getByTestId('dashboard-panels-container');

            expect(screen.getAllByTestId('upsell-cta')).toHaveLength(1);
            expect(within(dashboard).getByText('Proton Unlimited')).toBeInTheDocument();
            const [, unlimitedUpsell] = dashboard.childNodes;
            expect(within(unlimitedUpsell as HTMLElement).getByText('Proton Unlimited')).toBeInTheDocument();
            expect(within(unlimitedUpsell as HTMLElement).getByText('1 user')).toBeInTheDocument();
            expect(within(dashboard).queryByText('Proton Duo')).not.toBeInTheDocument();
            expect(within(dashboard).queryByText('Proton Family')).not.toBeInTheDocument();
        });

        it('shows Mail Plus on the Mail dashboard', async () => {
            const subscriptionPanel = await renderDashboard(APPS.PROTONMAIL);

            expect(within(subscriptionPanel).getByText('Mail Plus')).toBeInTheDocument();
            expect(within(subscriptionPanel).queryByText('Lumo Plus')).not.toBeInTheDocument();
        });
    });
});
