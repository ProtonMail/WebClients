import { getOrganizationRoleDetails } from '@proton/shared/lib/api/organizationRoles';
import type { OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';

import { ROLE_DETAILS_PAGE_SIZE, getAllOrganizationRoleDetails } from './index';

const detail = (id: string) => ({ Role: { OrganizationRoleID: id } }) as OrganizationRoleDetail;

describe('getAllOrganizationRoleDetails', () => {
    it('fetches every page until it has the total', async () => {
        const firstPage = Array.from({ length: ROLE_DETAILS_PAGE_SIZE }, (_, index) => detail(`${index}`));
        const api = vi
            .fn()
            .mockResolvedValueOnce({ RoleDetails: firstPage, Total: ROLE_DETAILS_PAGE_SIZE + 1 })
            .mockResolvedValueOnce({ RoleDetails: [detail('last')], Total: ROLE_DETAILS_PAGE_SIZE + 1 });

        const result = await getAllOrganizationRoleDetails(api);

        expect(result).toHaveLength(ROLE_DETAILS_PAGE_SIZE + 1);
        expect(api).toHaveBeenNthCalledWith(
            1,
            getOrganizationRoleDetails({ Page: 0, PageSize: ROLE_DETAILS_PAGE_SIZE })
        );
        expect(api).toHaveBeenNthCalledWith(
            2,
            getOrganizationRoleDetails({ Page: 1, PageSize: ROLE_DETAILS_PAGE_SIZE })
        );
    });

    it('stops on an empty page even if the total says otherwise', async () => {
        const api = vi.fn().mockResolvedValue({ RoleDetails: [], Total: 5 });

        expect(await getAllOrganizationRoleDetails(api)).toEqual([]);
        expect(api).toHaveBeenCalledTimes(1);
    });
});
