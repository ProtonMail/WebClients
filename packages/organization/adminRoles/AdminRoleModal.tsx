import { type FormEvent, type ReactElement, useEffect, useMemo, useState } from 'react';

import { c } from 'ttag';

import { useOrganizationKey } from '@proton/account/organizationKey/hooks';
import {
    type RoleHolderChanges,
    saveOrganizationRole,
} from '@proton/account/organizationRoleDetails/saveOrganizationRole';
import {
    canManageOwnerRole,
    getTranslatedRoleName,
    isOwnerRole,
    isValidRoleName,
} from '@proton/account/organizationRoles/helpers';
import {
    getAddedSensitivePermissions,
    getPermissionEditorSections,
} from '@proton/account/organizationRoles/permissionEditor';
import { usePermissionCatalog } from '@proton/account/permissionCatalog/hooks';
import { useUserPermissions } from '@proton/account/userPermissions/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Banner, BannerVariants } from '@proton/atoms/Banner/Banner';
import { Button } from '@proton/atoms/Button/Button';
import ModalTwo from '@proton/components/components/modalTwo/Modal';
import ModalTwoFooter from '@proton/components/components/modalTwo/ModalFooter';
import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';
import useFormErrors from '@proton/components/components/v2/useFormErrors';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import useLoading from '@proton/hooks/useLoading';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import type { OrganizationRoleDetail, PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';
import noop from '@proton/utils/noop';

import ModalHeaderWithTabs from '../members/rolesAndPermissions/ModalHeaderWithTabs';
import AdminRoleGroupsTab, { type RoleGroup } from './AdminRoleGroupsTab';
import AdminRoleNameTab from './AdminRoleNameTab';
import AdminRolePermissionsTab, { type PermissionsDraft } from './AdminRolePermissionsTab';
import AdminRoleUsersTab, { type RoleUser } from './AdminRoleUsersTab';
import { TabLoader } from './RoleHolderRows';
import { AdminRoleModalTab } from './adminRoleModalTab';
import { getNameList } from './helpers';
import { loadOrganizationRole } from './loadOrganizationRole';

const NO_PERMISSIONS: string[] = [];
const NO_CATALOG: PermissionCatalogEntry[] = [];

/** The role and its holders as they are now, which the edit is compared with */
interface SavedRole {
    /** None when creating a role */
    detail?: OrganizationRoleDetail;
    groups: RoleGroup[];
    users: RoleUser[];
}

const NEW_ROLE: SavedRole = { groups: [], users: [] };

/** The fields of the form */
interface RoleModel extends PermissionsDraft {
    name: string;
    description: string;
    groups: RoleGroup[];
    users: RoleUser[];
}

const getChanges = <T extends { ID: string }>(saved: T[], assigned: T[], canChange: boolean): RoleHolderChanges => {
    const savedIDs = saved.map(({ ID }) => ID);
    if (!canChange) {
        return { add: [], remove: [], keep: savedIDs };
    }
    const assignedIDs = assigned.map(({ ID }) => ID);
    return {
        add: assignedIDs.filter((id) => !savedIDs.includes(id)),
        remove: savedIDs.filter((id) => !assignedIDs.includes(id)),
        keep: savedIDs.filter((id) => assignedIDs.includes(id)),
    };
};

interface Props extends ModalStateProps {
    /** The role to show, or none to create one */
    detail?: OrganizationRoleDetail;
    /** The user may change the role's name, description and permissions */
    canEdit: boolean;
    /** The user may assign the role to groups and users, and unassign it */
    canAssign: boolean;
    initialTab?: AdminRoleModalTab;
}

/** Creates a custom role, or shows and edits an existing role and who holds it. */
const AdminRoleModal = ({ detail, canEdit, canAssign, initialTab = AdminRoleModalTab.Name, ...modalProps }: Props) => {
    const dispatch = useDispatch();
    const { createNotification } = useNotifications();
    const handleError = useErrorHandler();
    const { validator, onFormSubmit } = useFormErrors();
    const [saving, withSaving] = useLoading();
    const roleID = detail?.Role.OrganizationRoleID;
    const isCreate = !roleID;
    const isOwner = !!detail && isOwnerRole(detail.Role);
    // Groups can't hold Organization Admin
    const canAssignGroups = canAssign && !isOwner;
    const tabs: AdminRoleModalTab[] = isOwner
        ? [AdminRoleModalTab.Name, AdminRoleModalTab.Permissions, AdminRoleModalTab.Users]
        : [AdminRoleModalTab.Name, AdminRoleModalTab.Permissions, AdminRoleModalTab.Groups, AdminRoleModalTab.Users];

    // The edit starts from the role as it is now, not from the list loaded with the page (tech spec)
    const [saved, setSaved] = useState<SavedRole | undefined>(isCreate ? NEW_ROLE : undefined);
    const [model, setModel] = useState<RoleModel>({
        name: '',
        description: '',
        permissions: [],
        parked: {},
        groups: [],
        users: [],
    });
    const updateModel = (partial: Partial<RoleModel>) => setModel((model) => ({ ...model, ...partial }));
    const [nameTaken, setNameTaken] = useState(false);
    const [tabIndex, setTabIndex] = useState(Math.max(0, tabs.indexOf(initialTab)));
    const [catalog = NO_CATALOG] = usePermissionCatalog();
    const [userPermissions] = useUserPermissions();
    const [organizationKey] = useOrganizationKey();
    const actorPermissions = userPermissions?.Permissions;
    // Assigning Organization Admin also promotes the member, as in the Edit user modal
    const canAssignUsers =
        canAssign &&
        (!isOwner ||
            canManageOwnerRole({
                currentUserRoles: userPermissions?.Roles,
                isEditingSelf: false,
                hasOrgKeyAccess: Boolean(organizationKey?.privateKey),
            }));

    useEffect(() => {
        if (!roleID) {
            return;
        }
        let isActive = true;
        dispatch(loadOrganizationRole(roleID))
            .then((role) => {
                if (!isActive) {
                    return;
                }
                if (!role) {
                    createNotification({ type: 'error', text: c('Error').t`This role no longer exists` });
                    modalProps.onClose?.();
                    return;
                }
                setSaved(role);
                setModel({
                    name: getTranslatedRoleName(role.detail.Role),
                    description: role.detail.Role.Description ?? '',
                    permissions: role.detail.Permissions,
                    parked: {},
                    groups: role.groups,
                    users: role.users,
                });
            })
            .catch((error) => {
                if (!isActive) {
                    return;
                }
                handleError(error);
                modalProps.onClose?.();
            });
        return () => {
            isActive = false;
        };
    }, []);

    // Nothing to save when no tab can be changed: Organization Admin has no Groups tab, and only some admins assign it
    const readOnly = !canEdit && !canAssignGroups && !canAssignUsers;
    const savedPermissions = saved?.detail?.Permissions ?? NO_PERMISSIONS;
    const sections = useMemo(
        () =>
            getPermissionEditorSections({
                catalog,
                actorPermissions: actorPermissions ?? [],
                rolePermissions: savedPermissions,
            }),
        [catalog, actorPermissions, savedPermissions]
    );
    // The editor needs the catalog: without it, nothing is known about what a custom role may hold
    const permissionsReadOnly = !canEdit || catalog.length === 0;
    const addsSensitivePermissions =
        canEdit &&
        getAddedSensitivePermissions({ saved: savedPermissions, draft: model.permissions, catalog }).length > 0;
    const trimmedName = model.name.trim();

    const getNameError = () => {
        if (nameTaken) {
            return c('Error').t`Role name already taken`;
        }
        if (canEdit && trimmedName && !isValidRoleName(trimmedName)) {
            return c('Error').t`Use only letters, digits and single spaces between words`;
        }
    };

    /** The names of groups and users, for a notification */
    const getNames = (ids: string[], { groups, users }: SavedRole) => {
        const holders = [...groups, ...model.groups, ...users, ...model.users];
        const names = new Map(holders.map((holder) => [holder.ID, holder.Name || holder.Email]));
        return getNameList(ids.map((id) => names.get(id) || id));
    };

    const save = async (saved: SavedRole) => {
        const groups = getChanges(saved.groups, model.groups, canAssignGroups);
        const users = getChanges(saved.users, model.users, canAssignUsers);
        const result = await dispatch(
            saveOrganizationRole({
                current: saved.detail,
                canEdit,
                fields: { name: model.name, description: model.description, permissions: model.permissions },
                groups,
                users,
                catalog,
            })
        );

        if (result.status === 'nameTaken' || result.status === 'failed') {
            if (result.removed) {
                // A retry doesn't remove them again
                setSaved({
                    ...saved,
                    groups: saved.groups.filter(({ ID }) => !groups.remove.includes(ID)),
                    users: saved.users.filter(({ ID }) => !users.remove.includes(ID)),
                });
            }
            if (result.status === 'nameTaken') {
                setNameTaken(true);
                setTabIndex(0);
            } else {
                handleError(result.error);
            }
            return;
        }

        result.errors.forEach((error) => handleError(error, { notify: false }));
        if (result.failedIDs.length) {
            const names = getNames(result.failedIDs, saved);
            createNotification({
                type: 'error',
                text:
                    result.status === 'removalFailed'
                        ? c('Error').t`The role could not be removed from ${names}`
                        : c('Error').t`The role could not be updated for ${names}`,
            });
        } else {
            createNotification({ text: isCreate ? c('Success').t`Role created` : c('Success').t`Role updated` });
        }
        modalProps.onClose?.();
    };

    const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
        event.preventDefault();
        if (readOnly || saving || !saved) {
            return;
        }
        if (canEdit && (!onFormSubmit(event.currentTarget) || getNameError())) {
            setTabIndex(0);
            return;
        }
        void withSaving(save(saved));
    };

    const tabContent: Record<AdminRoleModalTab, { title: string; content: ReactElement }> = {
        [AdminRoleModalTab.Name]: {
            title: c('Title').t`Name`,
            content: (
                <AdminRoleNameTab
                    name={model.name}
                    description={model.description}
                    nameError={canEdit ? validator([requiredValidator(trimmedName), getNameError() ?? '']) : undefined}
                    readOnly={!canEdit}
                    onChangeName={(name) => {
                        updateModel({ name });
                        setNameTaken(false);
                    }}
                    onChangeDescription={(description) => updateModel({ description })}
                />
            ),
        },
        [AdminRoleModalTab.Permissions]: {
            title: c('Title').t`Permissions`,
            content: (
                <AdminRolePermissionsTab
                    sections={sections}
                    permissions={model.permissions}
                    parked={model.parked}
                    readOnly={permissionsReadOnly}
                    onChange={updateModel}
                />
            ),
        },
        [AdminRoleModalTab.Groups]: {
            title: c('Title').t`Groups`,
            content: (
                <AdminRoleGroupsTab
                    assigned={model.groups}
                    readOnly={!canAssignGroups}
                    onChange={(groups) => updateModel({ groups })}
                />
            ),
        },
        [AdminRoleModalTab.Users]: {
            title: c('Title').t`Users`,
            content: (
                <AdminRoleUsersTab
                    assigned={model.users}
                    groups={isOwner ? [] : model.groups}
                    readOnly={!canAssignUsers}
                    onChange={(users) => updateModel({ users })}
                />
            ),
        },
    };

    const title = isCreate ? c('Title').t`Create admin role` : c('Title').t`Edit admin role`;

    return (
        <ModalTwo
            as="form"
            size="xlarge"
            onSubmit={handleSubmit}
            {...modalProps}
            // The save closes the modal when it ends: closed before, it would close the next role opened
            onClose={saving ? noop : modalProps.onClose}
        >
            <ModalHeaderWithTabs
                title={title}
                tabIndex={tabIndex}
                onChangeTabIndex={setTabIndex}
                tabs={tabs.map((tab) => ({
                    title: tabContent[tab].title,
                    content: saved ? tabContent[tab].content : <TabLoader />,
                }))}
                style={{ minBlockSize: '30rem' }}
            />
            <ModalTwoFooter>
                <div className="flex flex-column gap-4 w-full">
                    {addsSensitivePermissions && (
                        <Banner variant={BannerVariants.WARNING}>
                            {c('Info').t`This role will have access to sensitive permissions.`}
                        </Banner>
                    )}
                    <div className="flex flex-nowrap justify-space-between gap-2">
                        {readOnly ? (
                            <Button className="ml-auto" onClick={modalProps.onClose}>{c('Action').t`Close`}</Button>
                        ) : (
                            <>
                                <Button onClick={modalProps.onClose} disabled={saving}>{c('Action').t`Cancel`}</Button>
                                <Button type="submit" color="norm" loading={saving} disabled={!saved}>
                                    {c('Action').t`Save`}
                                </Button>
                            </>
                        )}
                    </div>
                </div>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default AdminRoleModal;
