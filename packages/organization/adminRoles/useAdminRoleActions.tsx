import { c } from 'ttag';

import { deleteOrganizationRole, duplicateOrganizationRole } from '@proton/account/organizationRoleDetails/actions';
import {
    type RoleActions,
    canAssignRole,
    canCreateRole,
    getRoleActions,
} from '@proton/account/organizationRoles/helpers';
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

    const getActions = ({ Role, Permissions }: OrganizationRoleDetail): RoleActions => {
        const actions = getRoleActions({
            role: Role,
            rolePermissions: Permissions,
            actorPermissions,
            isAdminRolesEnabled,
        });
        // The copy only keeps the permissions a custom role can hold, which needs a loaded catalog
        return { ...actions, canDuplicate: actions.canDuplicate && isCatalogLoaded };
    };

    const duplicateRole = async (detail: OrganizationRoleDetail) => {
        if (!catalog?.length) {
            return;
        }
        try {
            await dispatch(duplicateOrganizationRole({ detail, catalog }));
            createNotification({ text: c('Success').t`Role created` });
        } catch (error) {
            handleError(error);
        }
    };

    const deleteRole = async ({ Role: { OrganizationRoleID } }: OrganizationRoleDetail) => {
        await dispatch(deleteOrganizationRole(OrganizationRoleID));
        createNotification({ text: c('Success').t`Role deleted` });
    };

    const canCreate = canCreateRole({ actorPermissions, isAdminRolesEnabled });
    // A new role starts without permissions, so only the assign permission matters
    const canAssignNewRole = canAssignRole({ actorPermissions, isAdminRolesEnabled, rolePermissions: [] });

    return { canCreate, canAssignNewRole, getActions, duplicateRole, deleteRole };
};

export default useAdminRoleActions;
