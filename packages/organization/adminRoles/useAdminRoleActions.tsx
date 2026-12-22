import { useCallback } from 'react';

import { c } from 'ttag';

import { deleteOrganizationRole, duplicateOrganizationRole } from '@proton/account/organizationRoleDetails/actions';
import { type RoleActions, canCreateRole, getRoleActions } from '@proton/account/organizationRoles/helpers';
import { usePermissionCatalog } from '@proton/account/permissionCatalog/hooks';
import { AdminRolesUIState, useAdminRolesUI, useUserPermissions } from '@proton/account/userPermissions/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import type { OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';

/** The actions of the Admin roles table: what the current user may do with each role, and the handlers. */
const useAdminRoleActions = () => {
    const [catalog] = usePermissionCatalog();
    const [{ Permissions: actorPermissions }] = useUserPermissions();
    const [adminRolesUIState] = useAdminRolesUI();
    const dispatch = useDispatch();
    const { createNotification } = useNotifications();
    const handleError = useErrorHandler();
    const isAdminRolesEnabled = adminRolesUIState === AdminRolesUIState.Enabled;
    const isCatalogLoaded = !!catalog?.length;

    const getActions = useCallback(
        ({ Role, Permissions }: OrganizationRoleDetail): RoleActions => {
            const actions = getRoleActions({
                role: Role,
                rolePermissions: Permissions,
                actorPermissions,
                isAdminRolesEnabled,
            });
            // The copy only keeps the permissions a custom role can hold, which needs a loaded catalog
            return { ...actions, canDuplicate: actions.canDuplicate && isCatalogLoaded };
        },
        [actorPermissions, isAdminRolesEnabled, isCatalogLoaded]
    );

    const duplicateRole = useCallback(
        async (detail: OrganizationRoleDetail) => {
            if (!catalog?.length) {
                return;
            }
            try {
                await dispatch(duplicateOrganizationRole({ detail, catalog }));
                createNotification({ text: c('Success').t`Role created` });
            } catch (error) {
                handleError(error);
            }
        },
        [catalog, dispatch, createNotification, handleError]
    );

    const deleteRole = useCallback(
        async ({ Role: { OrganizationRoleID } }: OrganizationRoleDetail) => {
            await dispatch(deleteOrganizationRole(OrganizationRoleID));
            createNotification({ text: c('Success').t`Role deleted` });
        },
        [dispatch, createNotification]
    );

    const canCreate = canCreateRole({ actorPermissions, isAdminRolesEnabled });

    return { canCreate, getActions, duplicateRole, deleteRole };
};

export default useAdminRoleActions;
