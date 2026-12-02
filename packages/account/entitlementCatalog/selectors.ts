import { createSelector } from '@reduxjs/toolkit';

import { createEntitlementResolverForOrgAndUser } from '@proton/payments/core/entitlements/resolver';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { selectAllSubscriptions } from '../allSubscriptions';
import { selectEntitlements } from '../entitlements';
import { selectOrganization } from '../organization';
import { selectUser } from '../user';
import { selectEntitlementCatalog } from './index';

/** The selector form of `useEntitlementChecksForOrgAndUser`, without its loading state. */
export const selectEntitlementChecksForOrgAndUser = createSelector(
    [selectEntitlementCatalog, selectEntitlements, selectAllSubscriptions, selectUser, selectOrganization],
    (entitlementCatalog, entitlements, allSubscriptions, user, organization) =>
        createEntitlementResolverForOrgAndUser({
            entitlementCatalog: entitlementCatalog.value,
            entitlements: entitlements.value,
            subscriptions: allSubscriptions.value ?? [],
            // Private apps load the user before they render, which `useUser` assumes too
            user: user.value as UserModel,
            organization: organization.value,
        })
);
