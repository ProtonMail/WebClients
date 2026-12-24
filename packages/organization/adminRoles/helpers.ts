import { c, msgid } from 'ttag';

import { getOrganizationRoleHolders } from '@proton/shared/lib/api/organizationRoles';
import type { Api } from '@proton/shared/lib/interfaces/Api';
import type { RoleHolder } from '@proton/shared/lib/interfaces/OrganizationRole';
import truncate from '@proton/utils/truncate';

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

// Same strings, variable names included, as the existing ones in the `Info` context, so they share one translation
export const getUserCount = (count: number) => c('Info').ngettext(msgid`${count} user`, `${count} users`, count);
export const getGroupCount = (count: number) => c('Info').ngettext(msgid`${count} group`, `${count} groups`, count);

const MAX_LISTED_NAMES = 3;
const MAX_NAME_LENGTH = 30;

/** Names for a notification: the first few, each shortened, then how many more there are. */
export const getNameList = (names: string[]) => {
    const listed = names
        .slice(0, MAX_LISTED_NAMES)
        .map((name) => truncate(name, MAX_NAME_LENGTH))
        .join(', ');
    const more = names.length - MAX_LISTED_NAMES;
    if (more <= 0) {
        return listed;
    }
    return c('Info').ngettext(msgid`${listed} and ${more} more`, `${listed} and ${more} more`, more);
};
