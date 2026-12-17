import { useCallback, useEffect, useMemo } from 'react';

import type {
    EntitlementChecksForOrgAndUser,
    EntitlementChecksForSelection,
    PlanSelectionForEntitlementChecks,
} from '@proton/payments/core/entitlements/interface';
import {
    createEntitlementResolverForOrgAndUser,
    createEntitlementResolverForSelection,
} from '@proton/payments/core/entitlements/resolver';
import { createHooks } from '@proton/redux-utilities/hooks';
import noop from '@proton/utils/noop';

import { useAllSubscriptions } from '../allSubscriptions/hooks';
import { useAllEntitlements } from '../entitlements/hooks';
import { useOrganization } from '../organization/hooks';
import { useDispatch, useSelector } from '../store/hooks';
import { useUser } from '../user/hooks';
import { isEntitlementCatalogNeededFor } from './helpers';
import { entitlementCatalogThunk, selectEntitlementCatalog } from './index';

const hooks = createHooks(entitlementCatalogThunk, selectEntitlementCatalog);

/**
 * The generic entitlements catalog: what each plan and addon nominally grants, identical for all users.
 *
 * This is plumbing for the resolver factories. To answer a question about the current organization or user, use
 * {@link useEntitlementChecksForOrgAndUser} instead; the catalog only knows about plans.
 *
 * Loads the catalog for every user, free users included. Use it only for plans the user doesn't have yet: checkout,
 * plan selection and upsells. For the account's own subscriptions use {@link useEntitlementCatalogForSubscriptions},
 * and for any other condition {@link useEntitlementCatalogWhen}.
 */
export const useEntitlementCatalog = hooks.useValue;
export const useGetEntitlementCatalog = hooks.useGet;

/**
 * Loads the catalog only while `isNeeded` is true, and returns it whenever it is already in the store.
 * `isLoading` is true only while a needed catalog hasn't arrived; a failed request ends loading without a catalog.
 *
 * Use it when the condition isn't just "the account has subscriptions": a feature flag, or a subscription or catalog
 * passed in by the caller. For the account's own subscriptions use {@link useEntitlementCatalogForSubscriptions}.
 *
 * @example
 * const { entitlementCatalog, isLoading } = useEntitlementCatalogWhen(isFlagEnabled && hasSubscriptions);
 */
export const useEntitlementCatalogWhen = (isNeeded: boolean) => {
    const dispatch = useDispatch();
    const { value, error } = useSelector(selectEntitlementCatalog);

    useEffect(() => {
        if (isNeeded) {
            dispatch(entitlementCatalogThunk()).catch(noop);
        }
    }, [dispatch, isNeeded]);

    return { entitlementCatalog: value, isLoading: isNeeded && value === undefined && error === undefined };
};

/**
 * Default way to read the catalog for questions about the account's own subscriptions. Loads it only when the account
 * has subscriptions, so free users and members send no request. `isLoading` also covers loading the subscriptions.
 *
 * If you also need the subscriptions array, call `useAllSubscriptions()` next to it; both read the same store value.
 *
 * @example
 * const { entitlementCatalog, isLoading } = useEntitlementCatalogForSubscriptions();
 */
export const useEntitlementCatalogForSubscriptions = () => {
    const [subscriptions, loadingSubscriptions] = useAllSubscriptions();
    const { entitlementCatalog, isLoading } = useEntitlementCatalogWhen(isEntitlementCatalogNeededFor(subscriptions));

    return { entitlementCatalog, isLoading: loadingSubscriptions || isLoading };
};

/**
 * Returns an EntitlementChecksForOrgAndUser and its loading state.
 *
 * This is the default entry point for entitlement questions: it answers about what the current organization and user
 * actually have, which is the precise source. Reach for {@link useEntitlementChecksForPlanSelection} /
 * {@link useCreateEntitlementChecksForPlanSelection} only for plan questions ("does this plan include VPN?"), or call
 * `withSelection` on the resolver returned here when you need both answers side by side.
 *
 * User/member and org entitlements require calls of different functions, because different UIs have different needs.
 * For example, as an admin of an organization, I can have two questions: what are overall entitlements for my
 * organization, and what are the entitlements of my user specifically? The first question is answered by the org
 * entitlements, the second question is answered by the user/member entitlements. Before calling a function, carefully
 * consider what is your use case and what question your page is trying to answer.
 *
 * - resolver.resolveForMember(name)  → user-effective ResolvedEntitlement (scope derived from Entitlement.Scope)
 * - resolver.resolveTotal(name)      → org-total ResolvedEntitlement (always reads OrganizationEntitlements)
 * - resolver.quantityForMember(name) → user-effective quantity (number)
 * - resolver.quantityTotal(name)     → org-total quantity (number)
 *
 * Examples of quick checks:
 * - resolver.isB2B
 * - resolver.hasLumo
 * - resolver.hasSentinel
 * - resolver.hasVpn
 *
 * @example
 * const [entitlements, loading] = useEntitlementChecksForOrgAndUser();
 * const maxSpace = entitlements.quantityForMember(EntitlementName.MaxSpace);
 * const isB2B = entitlements.isB2B;
 */
export const useEntitlementChecksForOrgAndUser = (): [EntitlementChecksForOrgAndUser, boolean] => {
    const [allEntitlements, loadingEntitlements] = useAllEntitlements();
    const [allSubscriptions, loadingAllSubscriptions] = useAllSubscriptions();
    const { entitlementCatalog, isLoading: loadingEntitlementCatalog } = useEntitlementCatalogForSubscriptions();
    const [user] = useUser();
    const [organization, loadingOrganization] = useOrganization();

    const resolver = useMemo(() => {
        return createEntitlementResolverForOrgAndUser({
            entitlementCatalog,
            entitlements: allEntitlements,
            subscriptions: allSubscriptions ?? [],
            user,
            organization,
        });
    }, [entitlementCatalog, allEntitlements, allSubscriptions, user, organization]);

    const loading = loadingEntitlements || loadingAllSubscriptions || loadingEntitlementCatalog || loadingOrganization;
    return [resolver, loading];
};

/**
 * Returns a function that creates a resolver answering entitlement questions about a specific plan selection
 * (plan name, PlanIDs, subscription), independently of what the current user or organization actually has.
 *
 * Use this when the selection is only known later — e.g. inside an event handler or a checkout flow. When the
 * selection is already available during render, prefer {@link useEntitlementChecksForPlanSelection}.
 *
 * Note: this resolver compares against the generic entitlements catalog, not against the user's actual entitlements.
 * Prefer {@link useEntitlementChecksForOrgAndUser} (backed by {@link createEntitlementResolverForOrgAndUser}) for
 * questions about the current organization or user; use the selection resolver only for plan questions, such as
 * "does this plan include VPN?" or "what would this subscription grant?".
 *
 * @example
 * const getResolver = useCreateEntitlementChecksForPlanSelection();
 * const handlePlanClick = (planName: PlanName) => {
 *     const resolver = getResolver(planName);
 *     if (!resolver.hasVpn) {
 *         showUpgradeHint();
 *     }
 * };
 */
export const useCreateEntitlementChecksForPlanSelection = () => {
    const [entitlementCatalog] = useEntitlementCatalog();

    return useCallback(
        (selection: PlanSelectionForEntitlementChecks) =>
            createEntitlementResolverForSelection(entitlementCatalog, selection),
        [entitlementCatalog]
    );
};

/**
 * Same as {@link useCreateEntitlementChecksForPlanSelection}, but returns a memoized resolver for a selection that is
 * already known during render. Pass a reference-stable `selection`, otherwise the memo is defeated.
 *
 * Note: this resolver compares against the generic entitlements catalog, not against the user's actual entitlements.
 * Prefer {@link useEntitlementChecksForOrgAndUser} for questions about the current organization or user; use the
 * selection resolver only for plan questions, such as "does this plan include VPN?" or "what would this subscription
 * grant?".
 *
 * @example
 * const [checks] = useEntitlementChecksForPlanSelection(planName);
 * const planHasVpn = checks.hasVpn;
 */
export const useEntitlementChecksForPlanSelection = (
    selection: PlanSelectionForEntitlementChecks
): [EntitlementChecksForSelection, boolean] => {
    const [entitlementCatalog, loading] = useEntitlementCatalog();

    const checks = useMemo(() => {
        return createEntitlementResolverForSelection(entitlementCatalog, selection);
    }, [entitlementCatalog, selection]);

    return [checks, loading];
};
