import { getOrganizationRoleHolders } from '@proton/shared/lib/api/organizationRoles';
import { ROLE_SOURCE, type RoleHolder } from '@proton/shared/lib/interfaces/OrganizationRole';

import { ROLE_HOLDERS_PAGE_SIZE, getAllRoleHolders } from './helpers';

const holder = (id: string) =>
    ({
        Source: ROLE_SOURCE.USER,
        SourceID: id,
        SourceDisplayName: id,
        SourceEmail: `${id}@example.com`,
        SourceGroupMemberCount: null,
    }) satisfies RoleHolder;

describe('getAllRoleHolders', () => {
    it('fetches every page until it has the total', async () => {
        const firstPage = Array.from({ length: ROLE_HOLDERS_PAGE_SIZE }, (_, index) => holder(`${index}`));
        const api = vi
            .fn()
            .mockResolvedValueOnce({ RoleHolders: firstPage, Total: ROLE_HOLDERS_PAGE_SIZE + 1 })
            .mockResolvedValueOnce({ RoleHolders: [holder('last')], Total: ROLE_HOLDERS_PAGE_SIZE + 1 });

        const result = await getAllRoleHolders(api, 'role-id');

        expect(result).toHaveLength(ROLE_HOLDERS_PAGE_SIZE + 1);
        expect(api).toHaveBeenNthCalledWith(
            1,
            getOrganizationRoleHolders('role-id', { Page: 0, PageSize: ROLE_HOLDERS_PAGE_SIZE })
        );
        expect(api).toHaveBeenNthCalledWith(
            2,
            getOrganizationRoleHolders('role-id', { Page: 1, PageSize: ROLE_HOLDERS_PAGE_SIZE })
        );
    });

    it('stops on an empty page even if the total says otherwise', async () => {
        const api = vi.fn().mockResolvedValue({ RoleHolders: [], Total: 5 });

        expect(await getAllRoleHolders(api, 'role-id')).toEqual([]);
        expect(api).toHaveBeenCalledTimes(1);
    });
});
