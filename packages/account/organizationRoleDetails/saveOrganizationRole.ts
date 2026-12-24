import type { ThunkAction, ThunkDispatch, UnknownAction } from '@reduxjs/toolkit';

import type { ProtonThunkArguments } from '@proton/redux-shared-store-types/interface';
import { CacheType } from '@proton/redux-utilities/interface';
import { getApiError } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { getSilentApi } from '@proton/shared/lib/api/helpers/customConfig';
import { API_CUSTOM_ERROR_CODES } from '@proton/shared/lib/errors';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { GroupMember } from '@proton/shared/lib/interfaces/GroupMember';
import type { OrganizationRoleDetail, PermissionCatalogEntry } from '@proton/shared/lib/interfaces/OrganizationRole';
import noop from '@proton/utils/noop';

import { type GroupMembersState, groupMembersThunk, selectGroupMembers } from '../groupMembers';
import { updateGroupRoles } from '../groups';
import type { KtState } from '../kt';
import { type MembersState, getMemberRoles, invalidateMembersRoles, membersThunk } from '../members';
import {
    assignMemberRoles,
    getMembersByEmail,
    provideOrgKeyAccessToGroupMembers,
    provideOrgKeyAccessToMember,
} from '../members/actions';
import type { OrganizationKeyState } from '../organizationKey';
import type { OrganizationRolesState } from '../organizationRoles';
import {
    getPermissionsRequireOrgKey,
    getUserSourcedRoleIds,
    isOrgKeyRequired,
    isRoleNameTaken,
} from '../organizationRoles/helpers';
import { type CustomRoleFields, createCustomOrganizationRole, updateCustomOrganizationRole } from './actions';
import { type OrganizationRoleDetailsState, organizationRoleDetailsThunk } from './index';

type RoleGroupsState = GroupMembersState & MembersState & KtState & OrganizationKeyState & OrganizationRolesState;

type RoleGroupsDispatch = ThunkDispatch<RoleGroupsState, ProtonThunkArguments, UnknownAction>;

interface RoleChangeResult {
    /** The groups or members that failed */
    failedIDs: string[];
    errors: unknown[];
}

/** Runs a change on each ID, one at a time. Returns those that failed, without throwing. */
const changeEach = async (ids: string[], change: (id: string) => Promise<void>): Promise<RoleChangeResult> => {
    const failedIDs: string[] = [];
    const errors: unknown[] = [];
    for (const id of ids) {
        try {
            await change(id);
        } catch (error) {
            failedIDs.push(id);
            errors.push(error);
        }
    }
    return { failedIDs, errors };
};

/** Adds or removes the role on one group, then returns the group's members. */
const changeGroupRole = async (
    dispatch: RoleGroupsDispatch,
    { roleID, groupID, added, api }: { roleID: string; groupID: string; added: boolean; api: Api }
) => {
    await dispatch(
        updateGroupRoles({
            group: { ID: groupID },
            currentRoleIds: new Set(added ? [] : [roleID]),
            desiredRoleIds: new Set(added ? [roleID] : []),
            api,
        })
    );
    return Object.values(await dispatch(groupMembersThunk({ groupId: groupID })));
};

/**
 * The members' roles come from their groups too, so the Users page shows them again. Only a cache refresh: the groups
 * are already saved, so a failure here doesn't fail the update.
 */
const refreshMembersRoles = async (dispatch: RoleGroupsDispatch, groupMembers: GroupMember[]) => {
    if (!groupMembers.length) {
        return;
    }
    try {
        const membersByEmail = getMembersByEmail(await dispatch(membersThunk()));
        const members = groupMembers.flatMap(({ Email }) => {
            const member = Email ? membersByEmail.get(Email) : undefined;
            return member ? [member] : [];
        });
        if (members.length) {
            dispatch(invalidateMembersRoles({ members }));
        }
    } catch {
        // The Users page shows the roles it already loaded until it reloads
    }
};

/**
 * Adds or removes the role on groups, one request per group. Returns the groups that failed, without throwing. The
 * members don't get the organization key here: see `provideOrgKeyToRoleHolders`.
 */
export const changeGroupsRole = ({
    roleID,
    groupIDs,
    added,
    api,
}: {
    roleID: string;
    groupIDs: string[];
    added: boolean;
    api: Api;
}): ThunkAction<Promise<RoleChangeResult>, RoleGroupsState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch) => {
        const changedGroupMembers: GroupMember[] = [];
        const result = await changeEach(groupIDs, async (groupID) => {
            changedGroupMembers.push(...(await changeGroupRole(dispatch, { roleID, groupID, added, api })));
        });
        await refreshMembersRoles(dispatch, changedGroupMembers);
        return result;
    };
};

type RoleUsersState = MembersState & KtState & OrganizationKeyState & OrganizationRolesState;

/**
 * Assigns or unassigns the role on one member, as the Edit user modal does: assigning Organization Admin, or another
 * predefined role that needs the organization key, also promotes the member in the same request.
 */
const changeMemberRole = async (
    dispatch: ThunkDispatch<RoleUsersState, ProtonThunkArguments, UnknownAction>,
    { roleID, memberID, added, api }: { roleID: string; memberID: string; added: boolean; api: Api }
) => {
    const member = (await dispatch(membersThunk())).find(({ ID }) => ID === memberID);
    if (!member) {
        throw new Error('Member not found');
    }
    // Fresh roles: the request replaces only this role, but the promotion depends on the others
    const currentRoles = await dispatch(getMemberRoles({ member, cache: CacheType.None }));
    const desiredRoleIds = getUserSourcedRoleIds(currentRoles);
    if (added) {
        desiredRoleIds.add(roleID);
    } else {
        desiredRoleIds.delete(roleID);
    }
    await dispatch(assignMemberRoles({ member, currentRoles, desiredRoleIds, payload: null, api }));
};

/**
 * Assigns or unassigns the role on members, one at a time. Returns the members that failed, without throwing. Members
 * of a custom role don't get the organization key here: see `provideOrgKeyToRoleHolders`.
 */
export const changeUsersRole = ({
    roleID,
    memberIDs,
    added,
    api,
}: {
    roleID: string;
    memberIDs: string[];
    added: boolean;
    api: Api;
}): ThunkAction<Promise<RoleChangeResult>, RoleUsersState, ProtonThunkArguments, UnknownAction> => {
    return (dispatch) =>
        changeEach(memberIDs, (memberID) => changeMemberRole(dispatch, { roleID, memberID, added, api }));
};

/**
 * Gives the organization key to the members of groups and to members that hold a role needing it. It runs once
 * every assignment is done, since it can take minutes. Returns the groups and members that failed, without throwing.
 */
export const provideOrgKeyToRoleHolders = ({
    groupIDs,
    memberIDs,
    api,
}: {
    groupIDs: string[];
    memberIDs: string[];
    api: Api;
}): ThunkAction<Promise<RoleChangeResult>, RoleGroupsState & RoleUsersState, ProtonThunkArguments, UnknownAction> => {
    return async (dispatch, getState) => {
        const failedIDs: string[] = [];
        const errors: unknown[] = [];
        for (const groupID of groupIDs) {
            try {
                const groupMembers = Object.values(await dispatch(groupMembersThunk({ groupId: groupID })));
                // A failed load doesn't throw: it resolves to no members and stores the error
                const loadError = selectGroupMembers(getState())[groupID]?.error;
                if (loadError) {
                    throw loadError;
                }
                const result = await dispatch(provideOrgKeyAccessToGroupMembers({ groupMembers, api }));
                if (result.errors.length) {
                    failedIDs.push(groupID);
                    errors.push(...result.errors);
                }
            } catch (error) {
                failedIDs.push(groupID);
                errors.push(error);
            }
        }
        const members = await changeEach(memberIDs, async (memberID) => {
            const member = (await dispatch(membersThunk())).find(({ ID }) => ID === memberID);
            if (!member) {
                throw new Error('Member not found');
            }
            await dispatch(provideOrgKeyAccessToMember({ member, api }));
        });
        return { failedIDs: [...failedIDs, ...members.failedIDs], errors: [...errors, ...members.errors] };
    };
};

const sameItems = (a: string[], b: string[]) => a.length === b.length && new Set([...a, ...b]).size === a.length;

const hasFieldChanges = ({ Role, Permissions }: OrganizationRoleDetail, fields: CustomRoleFields) =>
    fields.name.trim() !== Role.Name ||
    fields.description.trim() !== (Role.Description ?? '') ||
    !sameItems(fields.permissions, Permissions);

/** The IDs of the groups or users that get, lose and keep the role */
export interface RoleHolderChanges {
    add: string[];
    remove: string[];
    keep: string[];
}

export type SaveRoleResult =
    /** The role isn't saved. `removed`: the groups and users to remove lost it, so a retry must not remove them again */
    | { status: 'nameTaken'; removed: boolean }
    | { status: 'failed'; removed: boolean; error: unknown }
    /** `removalFailed`: these groups and users still hold the role, and nothing after the removal ran */
    | { status: 'removalFailed' | 'saved'; failedIDs: string[]; errors: unknown[] };

/**
 * Creates or updates a role and who holds it. The order never grants more than asked, even when a step fails and the
 * next ones don't run: the removed groups and users lose the role, then the role changes, then the added groups and
 * users get it, then everyone who now needs the organization key gets it.
 */
export const saveOrganizationRole = ({
    current,
    canEdit,
    fields,
    groups,
    users,
    catalog,
}: {
    /** The role as it is now, or none to create it */
    current: OrganizationRoleDetail | undefined;
    /** Save the fields too, not only who holds the role */
    canEdit: boolean;
    fields: CustomRoleFields;
    groups: RoleHolderChanges;
    users: RoleHolderChanges;
    catalog: PermissionCatalogEntry[];
}): ThunkAction<
    Promise<SaveRoleResult>,
    OrganizationRoleDetailsState & RoleGroupsState & RoleUsersState,
    ProtonThunkArguments,
    UnknownAction
> => {
    return async (dispatch, _, extra) => {
        const api = getSilentApi(extra.api);
        const roleID = current?.Role.OrganizationRoleID;
        const isRoleChanged = !current || (canEdit && hasFieldChanges(current, fields));
        const refreshCounts = () => {
            if ([groups, users].some(({ add, remove }) => add.length || remove.length)) {
                dispatch(organizationRoleDetailsThunk({ cache: CacheType.None })).catch(noop);
            }
        };

        if (isRoleChanged) {
            try {
                // A fresh list, so a name taken since the edit started is found before anything changes
                const roleDetails = await dispatch(organizationRoleDetailsThunk({ cache: CacheType.None }));
                if (isRoleNameTaken({ name: fields.name, roles: roleDetails.map(({ Role }) => Role), roleID })) {
                    return { status: 'nameTaken', removed: false };
                }
            } catch (error) {
                return { status: 'failed', removed: false, error };
            }
        }

        const failedIDs: string[] = [];
        const errors: unknown[] = [];
        const collect = async (change: Promise<RoleChangeResult>) => {
            const result = await change;
            failedIDs.push(...result.failedIDs);
            errors.push(...result.errors);
        };

        if (roleID) {
            const removal = { roleID, added: false, api };
            await collect(dispatch(changeGroupsRole({ ...removal, groupIDs: groups.remove })));
            await collect(dispatch(changeUsersRole({ ...removal, memberIDs: users.remove })));
        }
        if (failedIDs.length) {
            refreshCounts();
            return { status: 'removalFailed', failedIDs, errors };
        }

        let detail = current;
        try {
            if (!detail) {
                detail = await dispatch(createCustomOrganizationRole(fields));
            } else if (isRoleChanged) {
                detail = await dispatch(
                    updateCustomOrganizationRole({ roleID: detail.Role.OrganizationRoleID, ...fields })
                );
            }
        } catch (error) {
            refreshCounts();
            if (getApiError(error).code === API_CUSTOM_ERROR_CODES.ALREADY_EXISTS) {
                return { status: 'nameTaken', removed: true };
            }
            return { status: 'failed', removed: true, error };
        }

        const { Role: role } = detail;
        const addition = { roleID: role.OrganizationRoleID, added: true, api };
        await collect(dispatch(changeGroupsRole({ ...addition, groupIDs: groups.add })));
        await collect(dispatch(changeUsersRole({ ...addition, memberIDs: users.add })));

        const requiresOrgKey = ({ Role, Permissions }: OrganizationRoleDetail) =>
            catalog.length ? getPermissionsRequireOrgKey(Permissions, catalog) : isOrgKeyRequired(Role);
        if (requiresOrgKey(detail)) {
            // Those who keep the role lack the key only when the role didn't need it before
            const startsRequiringOrgKey = current && !requiresOrgKey(current);
            const getIDsNeedingKey = ({ add, keep }: RoleHolderChanges) => [
                ...add.filter((id) => !failedIDs.includes(id)),
                ...(startsRequiringOrgKey ? keep : []),
            ];
            await collect(
                dispatch(
                    provideOrgKeyToRoleHolders({
                        groupIDs: getIDsNeedingKey(groups),
                        // Members got Organization Admin, or another predefined role needing the key, with their promotion
                        memberIDs: isOrgKeyRequired(role) ? [] : getIDsNeedingKey(users),
                        api,
                    })
                )
            );
        }

        refreshCounts();
        return { status: 'saved', failedIDs, errors };
    };
};
