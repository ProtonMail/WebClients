import { createHooks } from '@proton/redux-utilities/hooks';
import { USER_ROLES } from '@proton/shared/lib/constants';
import { getCanUpdateBilling } from '@proton/shared/lib/helpers/orgPermissions';
import { useFlag } from '@proton/unleash/useFlag';

import { useEntitlementChecksForOrgAndUser } from '../entitlementCatalog/hooks';
import { useOrganization } from '../organization/hooks';
import { useSelector } from '../store/hooks';
import { useUser } from '../user/hooks';
import { type UserPermissionsState, selectUserPermissions, userPermissionsThunk } from './index';

const hooks = createHooks(userPermissionsThunk, selectUserPermissions);

const selectUserPermissionsError = (state: UserPermissionsState) => {
    return selectUserPermissions(state).error;
};

const selectUserPermissionsSettled = (state: UserPermissionsState) => {
    return selectUserPermissions(state).meta.fetchedAt !== 0;
};

export const useUserPermissions = hooks.useValueWithDefault;

export const useBillingPermissions = () => {
    const [user] = useUser();
    const [userPermissions] = useUserPermissions();
    const error = useSelector(selectUserPermissionsError);
    const settled = useSelector(selectUserPermissionsSettled);
    // A role change or failed refresh can leave a previous grant in the cache.
    const permissions = !error && userPermissions.role === user.Role ? userPermissions.permissions : null;
    const pending = user.Role !== USER_ROLES.FREE_ROLE && !error && !settled && permissions === null;
    return { permissions, loading: pending };
};

export const useCanUpdateBilling = (): [boolean, boolean] => {
    const [user] = useUser();
    const { permissions, loading: loadingUserPermissions } = useBillingPermissions();
    return [getCanUpdateBilling(user, permissions), loadingUserPermissions];
};

export enum AdminRolesUIState {
    Hidden = 'hidden',
    Disabled = 'disabled',
    Enabled = 'enabled',
}

export const useAdminRolesUI = (): [AdminRolesUIState, boolean] => {
    const [userPermissions, loadingUserPermissions] = useUserPermissions();
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();
    const [organization, loadingOrganization] = useOrganization();
    const isAdminRolesWithMspEnabled = useFlag('AdminRolesWithMSP');

    const loading = loadingUserPermissions || loadingEntitlements || loadingOrganization;

    // Admin Roles is not integrated with MSP, hide its UI for now by FF
    const isMspOrganization = organization?.IsSubsidiary || entitlements.hasSubsidiaries;
    const hideForMSP = isMspOrganization && !isAdminRolesWithMspEnabled;
    if (!userPermissions?.ShowAdminRolesUI || hideForMSP) {
        return [AdminRolesUIState.Hidden, loading];
    }

    return [entitlements.hasAdminRoles ? AdminRolesUIState.Enabled : AdminRolesUIState.Disabled, loading];
};
