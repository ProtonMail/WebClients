import { getOrganizationRoleHolders } from '@proton/shared/lib/api/organizationRoles';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { RoleHolder } from '@proton/shared/lib/interfaces/OrganizationRole';

export const ROLE_HOLDERS_PAGE_SIZE = 150;

export const getAllRoleHolders = async (api: Api, roleID: string): Promise<RoleHolder[]> => {
    const result: RoleHolder[] = [];
    for (let page = 0; ; page++) {
        const { RoleHolders, Total } = await api<{ RoleHolders: RoleHolder[]; Total: number }>(
            getOrganizationRoleHolders(roleID, { Page: page, PageSize: ROLE_HOLDERS_PAGE_SIZE })
        );
        result.push(...RoleHolders);
        if (!RoleHolders.length || result.length >= Total) {
            return result;
        }
    }
};
