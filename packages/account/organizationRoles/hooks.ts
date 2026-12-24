import { useEffect } from 'react';

import { createHooks } from '@proton/redux-utilities/hooks';
import type { OrganizationRole } from '@proton/shared/lib/interfaces/OrganizationRole';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

import { organizationRoleDetailsThunk, selectOrganizationRoleDetails } from '../organizationRoleDetails';
import { permissionCatalogThunk } from '../permissionCatalog';
import { useDispatch, useSelector } from '../store/hooks';
import { isOrgKeyRequired } from './helpers';
import { organizationRolesThunk, selectOrganizationRoles } from './index';
import { selectAssignableRoleIDs, selectOrgKeyRoleIDs } from './selectors';

const hooks = createHooks(organizationRolesThunk, selectOrganizationRoles);

export const useOrganizationRoles = hooks.useValue;
export const useGetOrganizationRoles = hooks.useGet;

/** Unlike `useOrganizationRoleDetails`, loads only when needed and doesn't throw on errors. */
const useLoadRolePermissions = (isNeeded: boolean) => {
    const dispatch = useDispatch();

    useEffect(() => {
        if (isNeeded) {
            Promise.all([dispatch(organizationRoleDetailsThunk()), dispatch(permissionCatalogThunk())]).catch(noop);
        }
    }, [dispatch, isNeeded]);
};

/** `getRolesRequireOrgKey` for rendering: `false` until loaded. */
export const useRolesRequireOrgKey = (roles: OrganizationRole[]): boolean => {
    const isCustomAdminRolesEnabled = useFlag('CustomAdminRoles');
    const orgKeyRoleIDs = useSelector(selectOrgKeyRoleIDs);
    useLoadRolePermissions(isCustomAdminRolesEnabled && roles.length > 0);

    // TODO: remove with CustomAdminRoles
    if (!isCustomAdminRolesEnabled) {
        return roles.some(isOrgKeyRequired);
    }
    return roles.some(({ OrganizationRoleID }) => orgKeyRoleIDs?.has(OrganizationRoleID));
};

/** The roles the current user may assign: `undefined` when not needed, or when the role details couldn't be loaded. */
export const useAssignableRoleIDs = (isNeeded: boolean) => {
    const loadedRoleIDs = useSelector(selectAssignableRoleIDs);
    const { error } = useSelector(selectOrganizationRoleDetails);
    useLoadRolePermissions(isNeeded);

    if (!isNeeded) {
        return { assignableRoleIDs: undefined, isLoading: false };
    }
    return { assignableRoleIDs: loadedRoleIDs, isLoading: !loadedRoleIDs && !error };
};
