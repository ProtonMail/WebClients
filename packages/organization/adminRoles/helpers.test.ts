import { getOrganizationRoleHolders } from '@proton/shared/lib/api/organizationRoles';
import { ROLE_SOURCE, type RoleHolder } from '@proton/shared/lib/interfaces/OrganizationRole';

import { ROLE_HOLDERS_PAGE_SIZE, getAllRoleHolders, getNameList } from './helpers';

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

describe('getNameList', () => {
    it('lists up to three names', () => {
        expect(getNameList(['IT team'])).toBe('IT team');
        expect(getNameList(['IT team', 'Pass team', 'Sales'])).toBe('IT team, Pass team, Sales');
    });

    it('counts the names after the third', () => {
        expect(getNameList(['IT team', 'Pass team', 'Sales', 'Support'])).toBe('IT team, Pass team, Sales and 1 more');
        expect(getNameList(['A', 'B', 'C', 'D', 'E'])).toBe('A, B, C and 2 more');
    });

    it('shortens long names', () => {
        expect(getNameList(['Engineering and product design team Europe'])).toBe('Engineering and product desig…');
    });
});
