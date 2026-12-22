import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import type { ComponentType } from 'react';

import type { FormikErrors } from 'formik';
import { useFormik } from 'formik';
import { c, msgid } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useGetGroupMembers, useGroupMembers } from '@proton/account/groupMembers/hooks';
import { useGroupMemberships } from '@proton/account/groupMemberships/hooks';
import { getGroupRoles, updateGroupRoles } from '@proton/account/groups';
import { createGroup, deleteGroup, editGroup } from '@proton/account/groups/actions';
import { addGroupMembersThunk } from '@proton/account/groups/addGroupMember';
import { getIsSystemGroup } from '@proton/account/groups/groupFlags';
import { useGroups } from '@proton/account/groups/hooks';
import { useGroupRoles } from '@proton/account/groups/useGroupRoles';
import { invalidateMembersRoles } from '@proton/account/members';
import { provideOrgKeyAccessToMember } from '@proton/account/members/actions';
import { useGetMembers, useMembers } from '@proton/account/members/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { isOrgKeyRequired, isOwnerRole } from '@proton/account/organizationRoles/helpers';
import { useGetOrganizationRoles } from '@proton/account/organizationRoles/hooks';
import { useUser } from '@proton/account/user/hooks';
import { AdminRolesUIState, useAdminRolesUI, useUserPermissions } from '@proton/account/userPermissions/hooks';
import { useApi } from '@proton/app-context/useApi';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Loader } from '@proton/atoms/Loader/Loader';
import { useModalStateObject } from '@proton/components/components/modalTwo/useModalState';
import useErrorHandler from '@proton/components/hooks/useErrorHandler';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { CacheType } from '@proton/redux-utilities/interface';
import { checkMemberAddressAvailability } from '@proton/shared/lib/api/members';
import { emailValidator, requiredValidator } from '@proton/shared/lib/helpers/formValidators';
import type { Group } from '@proton/shared/lib/interfaces/Group';
import { GroupFlags, GroupPermissions } from '@proton/shared/lib/interfaces/Group';
import type { GroupMember } from '@proton/shared/lib/interfaces/GroupMember';
import { GROUP_MEMBER_PERMISSIONS, GROUP_MEMBER_TYPE } from '@proton/shared/lib/interfaces/GroupMember';
import type { EnhancedMember } from '@proton/shared/lib/interfaces/Member';
import setsContainSameElements from '@proton/utils/setsContainSameElements';

import { useResumeRoleAssignment } from '../../members/rolesAndPermissions/useResumeRoleAssignment';
import useGroupAvailableAddressDomains from '../hooks/useGroupAvailableAddressDomains';
import { GROUPS_RESTRICTION_REASON, GROUPS_STATE } from '../types';
import type { GroupFormData, GroupsManagementReturn, GroupsRestriction } from '../types';
import useGroupKeys from '../useGroupKeys';
import useGroupsProtonMeDomain from '../useGroupsProtonMeDomain';

const INITIAL_FORM_VALUES = (hasGroupMail: boolean): GroupFormData => ({
    name: '',
    description: '',
    address: '',
    permissions: hasGroupMail ? GroupPermissions.EveryoneCanSend : GroupPermissions.NobodyCanSend,
    members: '',
    adminRoles: [],
});

const useGroupsManagementLogic = (): GroupsManagementReturn | undefined => {
    const [organization] = useOrganization();
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();

    const handleError = useErrorHandler();
    const [members] = useMembers();
    const [memberships, loadingMemberships] = useGroupMemberships();
    const [groups, loadingGroups] = useGroups();
    const { value: groupRolesMap } = useGroupRoles({ groups });
    const [user, loadingUser] = useUser();
    const api = useApi();
    const dispatch = useDispatch();
    const getOrganizationRoles = useGetOrganizationRoles();
    const [adminRolesUIState, loadingAdminRolesUI] = useAdminRolesUI();
    const [{ permissions }] = useUserPermissions();
    const { createNotification } = useNotifications();
    const [selectedGroupId, setSelectedGroupId] = useState<string | undefined>(undefined);
    const selectedGroup = groups?.find((group) => group.ID === selectedGroupId);
    const [uiState, setUiState] = useState<GROUPS_STATE>(GROUPS_STATE.EMPTY);
    const addUsersToGroupModal = useModalStateObject();
    const { resumingSourceId: resumingGroupId, toggleResumeAll } = useResumeRoleAssignment({
        successText: c('Info').t`Group roles assigned`,
        getErrorText: (failedCount) =>
            c('Error').ngettext(
                msgid`Role assignment could not be completed for ${failedCount} group`,
                `Role assignment could not be completed for ${failedCount} groups`,
                failedCount
            ),
    });
    const getGroupMembers = useGetGroupMembers();
    const getLatestMembers = useGetMembers();
    const { getMemberPublicKeys } = useGroupKeys();

    const addGroupMembers = async (group: Group, emails: string[]) => {
        try {
            await dispatch(addGroupMembersThunk({ group, emails, getMemberPublicKeys }));
            createNotification({
                type: 'success',
                text: c('Info').ngettext(
                    msgid`${emails.length} member added to the group`,
                    `${emails.length} members added to the group`,
                    emails.length
                ),
            });
        } catch (e: unknown) {
            handleError(e);
        }
    };
    const [groupsProtonMeDomain] = useGroupsProtonMeDomain();
    const { primarySuggestion, loading: loadingDomains } = useGroupAvailableAddressDomains();

    const addressToMemberMap = useMemo(() => {
        const value: { [id: string]: EnhancedMember | undefined } = {};
        for (const member of members ?? []) {
            if (member.Addresses) {
                for (const address of member.Addresses) {
                    value[address.ID] = member;
                }
            }
        }
        return value;
    }, [members]);

    const addressEmailToMemberMap = useMemo(() => {
        const value: { [email: string]: EnhancedMember | undefined } = {};
        for (const member of members ?? []) {
            if (member.Addresses) {
                for (const address of member.Addresses) {
                    value[address.Email] = member;
                }
            }
        }
        return value;
    }, [members]);

    const [selectedDomain, setSelectedDomain] = useState<string | null>(null);

    useEffect(() => {
        if (primarySuggestion.domain && selectedDomain === null) {
            setSelectedDomain(primarySuggestion.domain);
        }
    }, [primarySuggestion, selectedDomain]);

    const [groupMembers, loadingGroupMembers] = useGroupMembers(selectedGroup?.ID);

    const transformedGroupMembers: GroupMember[] | undefined =
        groupMembers !== undefined ? Object.values(groupMembers) : [];

    const hasDuplicateNameValidator = (name: string): string => {
        const countGroupsWithName = groups?.filter(({ Name }) => Name === name).length ?? 0;
        const groupNameLimit = uiState === GROUPS_STATE.NEW ? 0 : 1;
        return countGroupsWithName > groupNameLimit ? c('Error').t`Name already exists` : '';
    };

    const form = useFormik({
        initialValues: INITIAL_FORM_VALUES(entitlements.hasGroupMail),
        onSubmit: () => {},
        validateOnChange: true,
        validateOnMount: false,
        validate: ({ name, address }) => {
            const errors: FormikErrors<GroupFormData> = {};
            const nameRequiredError = requiredValidator(name);
            const nameDuplicateError = hasDuplicateNameValidator(name);
            const addressError = emailValidator(`${address}@${selectedDomain}`);
            if (nameRequiredError) {
                errors.name = nameRequiredError;
            }
            if (nameDuplicateError) {
                errors.name = nameDuplicateError;
            }
            if (uiState === GROUPS_STATE.NEW && addressError) {
                errors.address = addressError;
            }
            return errors;
        },
    });

    const { resetForm, values: formValues } = form;

    const isLoading =
        !organization ||
        loadingGroups ||
        loadingDomains ||
        loadingUser ||
        loadingMemberships ||
        loadingEntitlements ||
        !groups ||
        !members ||
        !selectedDomain ||
        !primarySuggestion.domain ||
        !user ||
        !memberships;

    if (isLoading) {
        return undefined;
    }

    const getSerializedGroup: GroupsManagementReturn['getSerializedGroup'] = () => {
        const allowedTypes = uiState === GROUPS_STATE.NEW || uiState === GROUPS_STATE.EDIT;
        if (!allowedTypes) {
            return;
        }
        const email =
            uiState === GROUPS_STATE.NEW && formValues.address
                ? `${formValues.address}@${selectedDomain}`
                : formValues.address;
        return {
            type: uiState,
            payload: {
                id: selectedGroup?.ID,
                name: formValues.name,
                email,
                domain: selectedDomain,
                description: formValues.description,
                permissions: formValues.permissions,
                flags: selectedGroup?.Flags ?? GroupFlags.None, // preserve existing flags on edit; new groups start with no flags
            },
        };
    };

    const onDeleteGroup = async () => {
        if (!selectedGroup) {
            return;
        }

        try {
            await dispatch(deleteGroup(selectedGroup));
            createNotification({ type: 'success', text: c('Info').t`Group deleted` });
            resetForm();
            setSelectedGroupId(undefined);
            setUiState(GROUPS_STATE.EMPTY);
        } catch (error) {
            handleError(error);
        }
    };

    const provideOrgKeyAccessToGroupMembers = async (
        groupMembers: GroupMember[],
        onCancel?: () => boolean
    ): Promise<{ cancelled: boolean; errors: unknown[] }> => {
        const errors: unknown[] = [];
        const latestMembers = await getLatestMembers();
        for (const groupMember of groupMembers) {
            if (onCancel?.()) {
                return { cancelled: true, errors };
            }
            if (groupMember.Type === GROUP_MEMBER_TYPE.EXTERNAL) {
                continue;
            }
            const member = groupMember.Email ? addressEmailToMemberMap[groupMember.Email] : undefined;
            if (!member) {
                continue;
            }
            const latestMember = latestMembers.find(({ ID }) => ID === member.ID) ?? member;
            try {
                await dispatch(provideOrgKeyAccessToMember({ member: latestMember, api }));
            } catch (error) {
                errors.push(error);
            }
        }
        return { cancelled: false, errors };
    };

    const invalidateGroupMemberRoles = (groupMembersToInvalidate: GroupMember[]) => {
        // One commit for the whole group: dispatching per member re-renders the members table each time.
        const members = groupMembersToInvalidate.flatMap((groupMember) => {
            const member = groupMember.Email ? addressEmailToMemberMap[groupMember.Email] : undefined;
            return member ? [member] : [];
        });
        if (members.length) {
            dispatch(invalidateMembersRoles({ members }));
        }
    };

    const canAssignRoles = adminRolesUIState === AdminRolesUIState.Enabled;
    const canEditRoles =
        !loadingAdminRolesUI &&
        !!permissions?.['account.user.update'] &&
        adminRolesUIState !== AdminRolesUIState.Hidden &&
        (uiState === GROUPS_STATE.NEW ? canAssignRoles : selectedGroup?.roleState === 'full');

    const initialRoleIds = new Set(form.initialValues.adminRoles);
    const selectedRoleIds = new Set(formValues.adminRoles);
    const hasRoleChanges = !setsContainSameElements(initialRoleIds, selectedRoleIds);

    const syncGroupAdminRoles = async (group: Pick<Group, 'ID'>) => {
        if (!canEditRoles || !hasRoleChanges) {
            return;
        }

        const currentRoles = await dispatch(getGroupRoles({ group }));
        const currentRoleIds = new Set(currentRoles.map(({ Role }) => Role.OrganizationRoleID));
        // Only additions need the catalog. Group owners without account.user.read cannot fetch it.
        const hasAdditions = canAssignRoles && formValues.adminRoles.some((id) => !currentRoleIds.has(id));
        const organizationRoles = hasAdditions ? await getOrganizationRoles() : [];
        const ownerRoleIds = new Set(organizationRoles.filter(isOwnerRole).map((role) => role.OrganizationRoleID));
        // After a downgrade, only remove roles that were available to uncheck.
        const desiredRoleIds = canAssignRoles
            ? new Set(formValues.adminRoles.filter((id) => !ownerRoleIds.has(id)))
            : new Set([...currentRoleIds].filter((id) => !initialRoleIds.has(id) || selectedRoleIds.has(id)));
        if (setsContainSameElements(currentRoleIds, desiredRoleIds)) {
            return;
        }

        const addedRoleIds = [...desiredRoleIds].filter((id) => !currentRoleIds.has(id));
        const addedRolesRequireOrgKey = organizationRoles.some(
            (role) => addedRoleIds.includes(role.OrganizationRoleID) && isOrgKeyRequired(role)
        );

        await dispatch(updateGroupRoles({ group, currentRoleIds, desiredRoleIds, api }));

        if (addedRolesRequireOrgKey) {
            // Members inherit the group's roles. When a newly added role needs the organization key,
            // each non-admin member must be promoted so they receive it. Role removals are demoted by the BE.
            const { errors } = await provideOrgKeyAccessToGroupMembers(transformedGroupMembers);
            errors.forEach((error) => handleError(error, { notify: false }));
            if (errors.length > 0) {
                createNotification({
                    type: 'error',
                    text: c('Error').ngettext(
                        msgid`Role assignment could not be completed for ${errors.length} member`,
                        `Role assignment could not be completed for ${errors.length} members`,
                        errors.length
                    ),
                });
            }
        }

        invalidateGroupMemberRoles(transformedGroupMembers);
    };

    const handleSaveGroup = async () => {
        const serializedGroup = getSerializedGroup();
        if (!serializedGroup) {
            throw new Error('Unexpected save group state');
        }

        const { type, payload } = serializedGroup;
        const isNewGroup = type === GROUPS_STATE.NEW;

        const isGroupsProtonMeDomain = selectedDomain === groupsProtonMeDomain;

        // Don't check address availability for groups created on the groups.proton.me domain
        if (isNewGroup && !isGroupsProtonMeDomain) {
            // Check address availablity if address changed - not supported when in edit mode yet
            if (selectedGroup?.Address.Email !== payload.email) {
                await api(
                    checkMemberAddressAvailability({
                        Local: formValues.address,
                        Domain: selectedDomain,
                    })
                );
            }
        }

        // A role-only edit needs account.user.update, independently of permission to edit the group.
        const { initialValues } = form;
        const hasGroupChanges =
            formValues.name !== initialValues.name ||
            formValues.description !== initialValues.description ||
            formValues.permissions !== initialValues.permissions;
        const shouldSaveGroupDetails = isNewGroup || !selectedGroup || hasGroupChanges;
        const thunkAction = isNewGroup ? createGroup : editGroup;
        const Group = shouldSaveGroupDetails ? await dispatch(thunkAction({ api, group: payload })) : selectedGroup;

        if (isNewGroup) {
            createNotification({ type: 'success', text: c('Info').t`Group created` });
        }

        await syncGroupAdminRoles(Group);

        setUiState(GROUPS_STATE.VIEW);

        resetForm();
        setSelectedGroupId(Group.ID);
    };

    const getStoredAdminRoles = (groupID: string): string[] => {
        const stored = groups?.find((g) => g.ID === groupID);
        return stored?.GroupOrganizationRoles?.map(({ Role }) => Role.OrganizationRoleID) ?? [];
    };

    const handleEditGroup = (group: Group) => {
        setSelectedGroupId(group.ID);
        setUiState(GROUPS_STATE.EDIT);
        resetForm({
            values: {
                name: group.Name,
                description: group.Description,
                address: group.Address.Email,
                permissions: group.Permissions ?? GroupPermissions.EveryoneCanSend,
                members: '',
                adminRoles: getStoredAdminRoles(group.ID),
            },
        });
    };

    const handleViewGroup = (group: Group) => {
        setSelectedGroupId(group.ID);
        setUiState(GROUPS_STATE.VIEW);
        resetForm({
            values: {
                name: group.Name,
                description: group.Description,
                address: group.Address.Email,
                permissions: group.Permissions ?? GroupPermissions.NobodyCanSend,
                members: '',
                adminRoles: getStoredAdminRoles(group.ID),
            },
        });
    };

    const handleUnselectGroup = () => {
        setSelectedGroupId(undefined);
        setUiState(GROUPS_STATE.EMPTY);
    };

    const handleCreateGroup = () => {
        setUiState(GROUPS_STATE.NEW);
        resetForm({
            values: INITIAL_FORM_VALUES(entitlements.hasGroupMail),
        });
        setSelectedGroupId(undefined);
    };

    const handleDiscardChanges = () => {
        setUiState(groups.length === 0 ? GROUPS_STATE.EMPTY : GROUPS_STATE.VIEW);
        resetForm({
            values: INITIAL_FORM_VALUES(entitlements.hasGroupMail),
        });
    };

    const domainData = {
        loading: loadingDomains,
        selectedDomain,
        setSelectedDomain,
    };

    const filteredGroups = groups.filter((group) => {
        // Filter out system groups. They should never be displayed in the UI.
        if (getIsSystemGroup(group)) {
            return false;
        }
        // Admins see all remaining groups; non-admins only see groups they own.
        if (user.isAdmin) {
            return true;
        }
        return memberships.some(
            ({ GroupID, Permissions }) => GroupID === group.ID && Permissions & GROUP_MEMBER_PERMISSIONS.OWNER
        );
    });

    const resumeGroupRoleAssignment = async (groupId: string, isCancelRequested: () => boolean) => {
        const groupMembersById = await getGroupMembers(groupId);
        const groupMembersList = groupMembersById ? Object.values(groupMembersById) : [];
        const { cancelled, errors } = await provideOrgKeyAccessToGroupMembers(groupMembersList, isCancelRequested);
        errors.forEach((error) => handleError(error, { notify: false }));
        if (cancelled) {
            return;
        }

        await dispatch(getGroupRoles({ group: { ID: groupId }, cache: CacheType.None }));
        invalidateGroupMemberRoles(groupMembersList);

        if (errors.length > 0) {
            // Already traced above, so mark the group as failed without tracing a duplicate.
            throw Object.assign(new Error('Group role assignment incomplete'), { trace: false });
        }
    };

    const handleToggleRoleAssignments = () =>
        toggleResumeAll({
            sourceIds: filteredGroups.filter((group) => group.requiresOrgKeyPromotion).map(({ ID }) => ID),
            resume: resumeGroupRoleAssignment,
        });

    const getRestrictedBy = (): GroupsRestriction => {
        const isPlanUnsupported = !entitlements.hasGroups;

        if (isPlanUnsupported) {
            return { reason: GROUPS_RESTRICTION_REASON.PLAN_UNSUPPORTED };
        }
        if (resumingGroupId !== undefined) {
            return { reason: GROUPS_RESTRICTION_REASON.RESUMING_ROLE_ASSIGNMENT, groupId: resumingGroupId };
        }
        return { reason: GROUPS_RESTRICTION_REASON.NONE };
    };

    const restrictedBy = getRestrictedBy();

    return {
        groups: filteredGroups,
        restrictedBy,
        members,
        selectedGroup,
        uiState,
        form,
        groupMembers: transformedGroupMembers,
        addressToMemberMap,
        addressEmailToMemberMap,
        canEditRoles,
        hasRoleChanges,
        groupRolesMap,
        addUsersToGroupModal,
        loadingGroupMembers,
        domainData,
        getSerializedGroup,
        actions: {
            onDiscardChanges: handleDiscardChanges,
            onDeleteGroup,
            onEditGroup: handleEditGroup,
            onViewGroup: handleViewGroup,
            onSaveGroup: handleSaveGroup,
            onCreateGroup: handleCreateGroup,
            onAddGroupMembers: addGroupMembers,
            onUnselectGroup: handleUnselectGroup,
            onToggleRoleAssignments: handleToggleRoleAssignments,
        },
    };
};

const GroupsManagementContext = createContext<GroupsManagementReturn | null>(null);

export const useGroupsManagement = () => {
    const ctx = useContext(GroupsManagementContext);
    if (!ctx) {
        throw new Error('useGroupsManagement must be used within withGroupsManagementContext');
    }
    return ctx;
};

export const withGroupsManagementContext = <P extends object>(Component: ComponentType<P>) => {
    const WrappedComponent = (props: P) => {
        const groupsManagement = useGroupsManagementLogic();
        if (!groupsManagement) {
            return <Loader />;
        }
        return (
            <GroupsManagementContext.Provider value={groupsManagement}>
                <Component {...props} />
            </GroupsManagementContext.Provider>
        );
    };
    WrappedComponent.displayName = `withGroupsManagementContext(${Component.displayName || Component.name})`;
    return WrappedComponent;
};
