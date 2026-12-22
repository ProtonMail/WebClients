import { getOrganizationRoleDetails } from '@proton/shared/lib/api/organizationRoles';
import type { OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';

import {
    ROLE_DETAILS_PAGE_SIZE,
    getAllOrganizationRoleDetails,
    organizationRoleDetailsReducer,
    roleDetailCreated,
    roleDetailDeleted,
    roleDetailUpdated,
} from './index';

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

const state = (value: OrganizationRoleDetail[] | undefined) =>
    ({ value, error: undefined, meta: { type: 0, fetchedAt: 0, fetchedEphemeral: undefined } }) as any;
const reducer = organizationRoleDetailsReducer.organizationRoleDetails;

describe('roleDetailCreated', () => {
    it('adds the created role at the end of the list', () => {
        expect(reducer(state([detail('a')]), roleDetailCreated(detail('b'))).value).toEqual([detail('a'), detail('b')]);
    });

    it('ignores a role already in the list or a list not loaded yet', () => {
        expect(reducer(state([detail('a')]), roleDetailCreated(detail('a'))).value).toEqual([detail('a')]);
        expect(reducer(state(undefined), roleDetailCreated(detail('a'))).value).toBeUndefined();
    });
});

describe('roleDetailUpdated', () => {
    it('replaces the role in place', () => {
        const updated = { ...detail('a'), Permissions: ['account.user.read'] };
        expect(reducer(state([detail('a'), detail('b')]), roleDetailUpdated(updated)).value).toEqual([
            updated,
            detail('b'),
        ]);
    });

    it('ignores a list not loaded yet', () => {
        expect(reducer(state(undefined), roleDetailUpdated(detail('a'))).value).toBeUndefined();
    });
});

describe('roleDetailDeleted', () => {
    it('removes the deleted role from the list', () => {
        expect(reducer(state([detail('a'), detail('b')]), roleDetailDeleted('a')).value).toEqual([detail('b')]);
    });

    it('ignores a list not loaded yet', () => {
        expect(reducer(state(undefined), roleDetailDeleted('a')).value).toBeUndefined();
    });
});
