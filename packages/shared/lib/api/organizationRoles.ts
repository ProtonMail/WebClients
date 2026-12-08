export const getOrganizationRoles = () => ({
    method: 'get',
    url: 'permissions/v1/roles',
});

export const getOrganizationRoleDetails = ({ Page, PageSize }: { Page: number; PageSize: number }) => ({
    method: 'get',
    url: 'permissions/v1/roles/details',
    params: { Page, PageSize },
});

interface OrganizationRolePayload {
    Name: string;
    Description: string | null;
    Permissions: string[];
}

export const createOrganizationRole = (data: OrganizationRolePayload) => ({
    method: 'post',
    url: 'permissions/v1/roles',
    data,
});

export const updateOrganizationRole = (roleID: string, data: OrganizationRolePayload) => ({
    method: 'put',
    url: `permissions/v1/roles/${roleID}`,
    data,
});

export const deleteOrganizationRole = (roleID: string) => ({
    method: 'delete',
    url: `permissions/v1/roles/${roleID}`,
});

export const getOrganizationRoleHolders = (roleID: string, { Page, PageSize }: { Page: number; PageSize: number }) => ({
    method: 'get',
    url: `permissions/v1/roles/${roleID}/role-holders`,
    params: { Page, PageSize },
});

export const getPermissionCatalog = () => ({
    method: 'get',
    url: 'permissions/v1/catalog',
});

export const getMemberOrganizationRoles = (memberID: string) => ({
    method: 'get',
    url: `permissions/v1/members/${memberID}/roles`,
});

export const getMembersOrganizationRoles = (memberIDs: string[]) => ({
    method: 'post',
    url: 'permissions/v1/members/roles',
    data: {
        MemberIDs: memberIDs,
    },
});

export const getGroupOrganizationRoles = (groupID: string) => ({
    method: 'get',
    url: `permissions/v1/groups/${groupID}/roles`,
});

export const updateMemberOrganizationRoles = (
    memberID: string,
    { add, remove }: { add: string[]; remove: string[] }
) => ({
    method: 'put',
    url: `permissions/v1/members/${memberID}/roles`,
    data: {
        Add: add,
        Remove: remove,
    },
});

export const updateGroupOrganizationRoles = (
    groupID: string,
    { add, remove }: { add: string[]; remove: string[] }
) => ({
    method: 'put',
    url: `permissions/v1/groups/${groupID}/roles`,
    data: {
        Add: add,
        Remove: remove,
    },
});
