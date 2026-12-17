// @vitest-environment happy-dom
import { type ReactNode, createElement } from 'react';
import { Provider } from 'react-redux';

import { renderHook, waitFor } from '@testing-library/react';

import { PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import {
    type EntitlementCatalog,
    EntitlementScope,
    EntitlementType,
} from '@proton/payments/core/entitlements/interface';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { makeEntitlements } from '@proton/payments/testing/makeEntitlements';
import {
    type CataloguedPlan,
    prodCatalogGrantsForTesting,
    toOrganizationEntitlement,
} from '@proton/payments/testing/prodCatalogGrantsForTesting';
import { ProtonStoreContext } from '@proton/react-redux-store/ProtonStoreContext';
import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { getTestStore } from '@proton/redux-utilities/testing/getTestStore';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';
import { buildUser } from '@proton/shared/testing/buildUser';

import { useAllSubscriptions } from '../allSubscriptions/hooks';
import { useAllEntitlements } from '../entitlements/hooks';
import { useOrganization } from '../organization/hooks';
import { getModelState } from '../testing/getModelState';
import { useUser } from '../user/hooks';
import { useEntitlementCatalogForSubscriptions, useEntitlementChecksForOrgAndUser } from './hooks';
import { entitlementCatalogReducer } from './index';

const CATALOG_URL = 'payments/v6/plans/entitlements';
const mockUseAllEntitlements = vi.mocked(useAllEntitlements);
const mockUseAllSubscriptions = vi.mocked(useAllSubscriptions);
const mockUseUser = vi.mocked(useUser);
const mockUseOrganization = vi.mocked(useOrganization);

vi.mock('@proton/account/user/hooks', () => ({
    useUser: vi.fn(),
    useGetUser: vi.fn(),
}));

vi.mock('@proton/account/organization/hooks', () => ({
    useOrganization: vi.fn(),
    useGetOrganization: vi.fn(),
}));

vi.mock('@proton/account/entitlements/hooks', () => ({
    useAllEntitlements: vi.fn(),
    useGetAllEntitlements: vi.fn(),
}));

vi.mock('@proton/account/allSubscriptions/hooks', () => ({
    useAllSubscriptions: vi.fn(),
    useGetAllSubscriptions: vi.fn(),
}));

const serverCatalog = buildEntitlementCatalog(prodCatalogGrantsForTesting);
const api = vi.fn(({ url }: { url: string }) =>
    url === CATALOG_URL ? Promise.resolve(serverCatalog) : Promise.reject(new Error(`unexpected url ${url}`))
);
const catalogRequests = () => api.mock.calls.filter(([request]) => request.url === CATALOG_URL);

let catalogInStore: EntitlementCatalog | undefined;

const renderWithStore = <Result>(hook: () => Result) => {
    const { store } = getTestStore({
        reducer: { ...entitlementCatalogReducer },
        preloadedState: catalogInStore ? { entitlementCatalog: getModelState(catalogInStore) } : undefined,
        extraThunkArguments: { api } as unknown as ProtonThunkArguments,
    });
    const wrapper = ({ children }: { children: ReactNode }) =>
        createElement(Provider, { context: ProtonStoreContext, store, children });
    return renderHook(hook, { wrapper });
};

const renderChecks = () => renderWithStore(useEntitlementChecksForOrgAndUser);

beforeEach(() => {
    api.mockClear();
    catalogInStore = undefined;
    mockUseAllSubscriptions.mockReturnValue([undefined, false]);
    mockUseUser.mockReturnValue([buildUser(), false]);
    mockUseOrganization.mockReturnValue([undefined, false]);
});

describe('useEntitlements', () => {
    it('returns loading=true and resolver with quantity 0 when entitlements are loading', () => {
        mockUseAllEntitlements.mockReturnValue([undefined, true]);

        const { result } = renderChecks();

        expect(result.current[1]).toBe(true);
        expect(result.current[0].resolveForMember(EntitlementName.Business)).toEqual({
            name: EntitlementName.Business,
            quantity: 0,
            scope: EntitlementScope.Organization,
        });
    });

    it('resolver.resolve reads from OrganizationEntitlements for organization-scope entitlements', () => {
        const entitlements = makeEntitlements([
            {
                Name: EntitlementName.Business,
                Quantity: 1,
                Type: EntitlementType.Switch,
                Scope: EntitlementScope.Organization,
            },
        ]);
        mockUseAllEntitlements.mockReturnValue([entitlements, false]);

        const { result } = renderChecks();

        expect(result.current[0].resolveForMember(EntitlementName.Business)).toEqual({
            name: EntitlementName.Business,
            quantity: 1,
            scope: EntitlementScope.Organization,
        });
        expect(result.current[1]).toBe(false);
    });

    it('resolver.resolve reads from MemberEntitlements for member-assignable entitlements', () => {
        const entitlements = makeEntitlements(
            [
                {
                    Name: EntitlementName.MaxSpace,
                    Quantity: 500,
                    Type: EntitlementType.Value,
                    Scope: EntitlementScope.MemberAssignable,
                },
            ],
            [],
            [
                {
                    Name: EntitlementName.MaxSpace,
                    Quantity: 100,
                    Type: EntitlementType.Value,
                    Scope: EntitlementScope.MemberAssignable,
                },
            ]
        );
        mockUseAllEntitlements.mockReturnValue([entitlements, false]);

        const { result } = renderChecks();

        expect(result.current[0].resolveForMember(EntitlementName.MaxSpace)).toEqual({
            name: EntitlementName.MaxSpace,
            quantity: 100,
            scope: EntitlementScope.MemberAssignable,
        });
    });

    it('resolver.resolveTotal always reads from OrganizationEntitlements', () => {
        const entitlements = makeEntitlements(
            [
                {
                    Name: EntitlementName.MaxSpace,
                    Quantity: 500,
                    Type: EntitlementType.Value,
                    Scope: EntitlementScope.MemberAssignable,
                },
            ],
            [],
            [
                {
                    Name: EntitlementName.MaxSpace,
                    Quantity: 100,
                    Type: EntitlementType.Value,
                    Scope: EntitlementScope.MemberAssignable,
                },
            ]
        );
        mockUseAllEntitlements.mockReturnValue([entitlements, false]);

        const { result } = renderChecks();

        expect(result.current[0].resolveTotal(EntitlementName.MaxSpace)).toEqual({
            name: EntitlementName.MaxSpace,
            quantity: 500,
            scope: EntitlementScope.MemberAssignable,
        });
    });

    it('resolver reference is stable when entitlements data has not changed', () => {
        const entitlements = makeEntitlements([
            {
                Name: EntitlementName.Business,
                Quantity: 1,
                Type: EntitlementType.Switch,
                Scope: EntitlementScope.Organization,
            },
        ]);
        mockUseAllEntitlements.mockReturnValue([entitlements, false]);

        const { result, rerender } = renderChecks();
        const firstResolver = result.current[0];

        rerender();

        expect(result.current[0]).toBe(firstResolver);
    });

    it('resolver reference changes when entitlements data changes', () => {
        const entitlements1 = makeEntitlements([
            {
                Name: EntitlementName.MaxSpace,
                Quantity: 1000,
                Type: EntitlementType.Value,
                Scope: EntitlementScope.Organization,
            },
        ]);
        mockUseAllEntitlements.mockReturnValue([entitlements1, false]);

        const { result, rerender } = renderChecks();
        const firstResolver = result.current[0];

        const entitlements2 = makeEntitlements([
            {
                Name: EntitlementName.MaxSpace,
                Quantity: 2000,
                Type: EntitlementType.Value,
                Scope: EntitlementScope.Organization,
            },
        ]);
        mockUseAllEntitlements.mockReturnValue([entitlements2, false]);

        rerender();

        expect(result.current[0]).not.toBe(firstResolver);
    });

    it('exposes the factory accessors wired to allEntitlements', () => {
        const entitlements = makeEntitlements([
            {
                Name: EntitlementName.Business,
                Quantity: 1,
                Type: EntitlementType.Switch,
                Scope: EntitlementScope.Organization,
            },
        ]);
        mockUseAllEntitlements.mockReturnValue([entitlements, false]);

        const { result } = renderChecks();

        expect(result.current[0].quantityForMember(EntitlementName.Business)).toBe(1);
        expect(result.current[0].quantityTotal(EntitlementName.Business)).toBe(1);
    });

    it('returns loading=true while the subscriptions are loading', () => {
        mockUseAllEntitlements.mockReturnValue([makeEntitlements(), false]);
        mockUseAllSubscriptions.mockReturnValue([undefined, true]);

        const { result } = renderChecks();

        expect(result.current[1]).toBe(true);
    });

    it('matches subscription checks against every subscription', () => {
        const catalog = buildEntitlementCatalog({
            [PLANS.MAIL]: [EntitlementName.FlagsInbox],
            [PLANS.VPN_BUSINESS]: [EntitlementName.Business, EntitlementName.FlagsVpn],
        });
        catalogInStore = catalog;
        mockUseAllEntitlements.mockReturnValue([makeEntitlements(), false]);
        mockUseAllSubscriptions.mockReturnValue([
            [buildSubscription(PLANS.MAIL), buildSubscription(PLANS.VPN_BUSINESS)],
            false,
        ]);

        const { result } = renderChecks();

        expect(result.current[0].isVpnB2B).toBe(true);
        expect(result.current[0].isPassB2B).toBe(false);
    });

    it('returns loading=true while the organization is loading', () => {
        mockUseAllEntitlements.mockReturnValue([makeEntitlements(), false]);
        mockUseOrganization.mockReturnValue([undefined, true]);

        const { result } = renderChecks();

        expect(result.current[1]).toBe(true);
    });

    describe('users who cannot read the subscriptions of their organization', () => {
        const mockOrganizationWithPlan = (plan: CataloguedPlan, organization: Partial<OrganizationExtended>) => {
            mockUseAllEntitlements.mockReturnValue([
                makeEntitlements(prodCatalogGrantsForTesting[plan].map(toOrganizationEntitlement)),
                false,
            ]);
            mockUseAllSubscriptions.mockReturnValue([[], false]);
            mockUseOrganization.mockReturnValue([organization as OrganizationExtended, false]);
        };

        it.each([
            { case: 'a member', role: USER_ROLES.MEMBER_ROLE, IsSubsidiary: false },
            { case: 'a member of an MSP subsidiary', role: USER_ROLES.MEMBER_ROLE, IsSubsidiary: true },
            { case: 'an admin of an MSP subsidiary', role: USER_ROLES.ADMIN_ROLE, IsSubsidiary: true },
        ] as const)(
            'matches subscription checks against the organization entitlements for $case',
            ({ role, IsSubsidiary }) => {
                mockOrganizationWithPlan(PLANS.PASS_BUSINESS, { IsSubsidiary });
                mockUseUser.mockReturnValue([buildUser({ Role: role }), false]);

                const { result } = renderChecks();

                expect(result.current[0].isPassB2B).toBe(true);
                expect(result.current[0].isVpnB2B).toBe(false);
                expect(result.current[1]).toBe(false);
                expect(catalogRequests()).toHaveLength(0);
            }
        );

        it('does not match subscription checks for an admin whose subscriptions are empty', () => {
            mockOrganizationWithPlan(PLANS.PASS_BUSINESS, { IsSubsidiary: false });
            mockUseUser.mockReturnValue([buildUser({ Role: USER_ROLES.ADMIN_ROLE }), false]);

            const { result } = renderChecks();

            expect(result.current[0].isPassB2B).toBe(false);
            expect(result.current[0].isB2B).toBe(true);
        });
    });

    describe('loading the catalog', () => {
        it('does not load it for a free user and answers without it', () => {
            mockUseAllEntitlements.mockReturnValue([makeEntitlements(), false]);
            mockUseAllSubscriptions.mockReturnValue([[], false]);

            const { result } = renderChecks();

            expect(result.current[1]).toBe(false);
            expect(result.current[0].isB2B).toBe(false);
            expect(result.current[0].hasLumo).toBe(false);
            expect(catalogRequests()).toHaveLength(0);
        });

        it('does not load it while the subscriptions are loading', () => {
            mockUseAllEntitlements.mockReturnValue([makeEntitlements(), false]);
            mockUseAllSubscriptions.mockReturnValue([undefined, true]);

            renderChecks();

            expect(catalogRequests()).toHaveLength(0);
        });

        it('loads it once for a user with a subscription and stays loading until it arrives', async () => {
            mockUseAllEntitlements.mockReturnValue([makeEntitlements(), false]);
            mockUseAllSubscriptions.mockReturnValue([[buildSubscription(PLANS.VPN_BUSINESS)], false]);

            const { result } = renderChecks();

            expect(result.current[1]).toBe(true);
            expect(result.current[0].isVpnB2B).toBe(false);

            await waitFor(() => expect(result.current[1]).toBe(false));

            expect(result.current[0].isVpnB2B).toBe(true);
            expect(catalogRequests()).toHaveLength(1);
        });

        it('answers with a catalog another screen loaded even when it does not need one', () => {
            catalogInStore = serverCatalog;
            mockUseAllEntitlements.mockReturnValue([makeEntitlements(), false]);
            mockUseAllSubscriptions.mockReturnValue([[], false]);

            const { result } = renderChecks();

            expect(result.current[0].withSelection(PLANS.VPN_BUSINESS).isVpnB2B).toBe(true);
            expect(catalogRequests()).toHaveLength(0);
        });
    });
});
describe('useEntitlementCatalogForSubscriptions', () => {
    it('does not load the catalog for an account without subscriptions', () => {
        mockUseAllSubscriptions.mockReturnValue([[], false]);

        const { result } = renderWithStore(useEntitlementCatalogForSubscriptions);

        expect(result.current).toEqual({ entitlementCatalog: undefined, isLoading: false });
        expect(catalogRequests()).toHaveLength(0);
    });

    it('reports loading without loading the catalog while the subscriptions load', () => {
        mockUseAllSubscriptions.mockReturnValue([undefined, true]);

        const { result } = renderWithStore(useEntitlementCatalogForSubscriptions);

        expect(result.current).toEqual({ entitlementCatalog: undefined, isLoading: true });
        expect(catalogRequests()).toHaveLength(0);
    });

    it('loads the catalog once for an account with subscriptions', async () => {
        mockUseAllSubscriptions.mockReturnValue([[buildSubscription(PLANS.MAIL)], false]);

        const { result } = renderWithStore(useEntitlementCatalogForSubscriptions);

        expect(result.current.isLoading).toBe(true);
        await waitFor(() => expect(result.current).toEqual({ entitlementCatalog: serverCatalog, isLoading: false }));
        expect(catalogRequests()).toHaveLength(1);
    });
});
