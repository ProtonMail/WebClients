import { CacheType } from '@proton/redux-utilities/interface';
import {
    type OrganizationRoleDetail,
    PERMISSION_FLAGS,
    PREDEFINED_ROLE_NAME,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import { getRolesRequireOrgKey } from './actions';

vi.mock('../organizationRoleDetails', () => ({
    organizationRoleDetailsThunk: (options?: unknown) => ({ type: 'roleDetails', options }),
}));
vi.mock('../permissionCatalog', () => ({
    permissionCatalogThunk: (options?: unknown) => ({ type: 'catalog', options }),
}));

const detail = (OrganizationRoleID: string, Type: ROLE_TYPE, Name: string, Permissions: string[]) =>
    ({ Role: { OrganizationRoleID, Type, Name }, Permissions }) as OrganizationRoleDetail;

const owner = detail('1', ROLE_TYPE.PREDEFINED, PREDEFINED_ROLE_NAME.OWNER, ['account.user.delete']);
const userAdmin = detail('2', ROLE_TYPE.PREDEFINED, PREDEFINED_ROLE_NAME.USER_ADMIN, ['account.user.delete']);
const securityAdmin = detail('3', ROLE_TYPE.PREDEFINED, PREDEFINED_ROLE_NAME.SECURITY_ADMIN, ['pass.policy.read']);
const helpdesk = detail('1000', ROLE_TYPE.CUSTOM, 'Helpdesk', ['account.user.delete']);
const viewer = detail('1001', ROLE_TYPE.CUSTOM, 'Viewer', ['pass.policy.read']);

const catalog = [
    { Permission: 'account.user.delete', PermissionFlags: PERMISSION_FLAGS.REQUIRES_ORG_KEY },
    { Permission: 'pass.policy.read', PermissionFlags: 0 as PERMISSION_FLAGS },
];

const run = (
    roles: OrganizationRoleDetail[],
    {
        isFlagEnabled = true,
        details = [owner, userAdmin, securityAdmin, helpdesk, viewer],
        refetchedDetails = details,
    }: {
        isFlagEnabled?: boolean;
        details?: OrganizationRoleDetail[];
        refetchedDetails?: OrganizationRoleDetail[];
    } = {}
) => {
    const dispatch = vi.fn(async (action: { type: string; options?: { cache?: CacheType } }) => {
        if (action.type === 'catalog') {
            return catalog;
        }
        return action.options?.cache === CacheType.None ? refetchedDetails : details;
    });
    const unleashClient = { isEnabled: vi.fn((flag: string) => isFlagEnabled && flag === 'CustomAdminRoles') };
    const thunk = getRolesRequireOrgKey(roles.map(({ Role }) => Role));
    return { promise: thunk(dispatch as any, () => ({}) as any, { unleashClient } as any), dispatch };
};

describe('getRolesRequireOrgKey', () => {
    it('decides every role by its permissions with CustomAdminRoles on', async () => {
        expect(await run([owner]).promise).toBe(true);
        expect(await run([userAdmin]).promise).toBe(true);
        expect(await run([helpdesk]).promise).toBe(true);
        expect(await run([securityAdmin, viewer]).promise).toBe(false);
        expect(await run([viewer, helpdesk]).promise).toBe(true);
    });

    it('decides by predefined name and loads nothing with CustomAdminRoles off', async () => {
        const { promise, dispatch } = run([securityAdmin, userAdmin], { isFlagEnabled: false });

        expect(await promise).toBe(true);
        expect(await run([securityAdmin, helpdesk], { isFlagEnabled: false }).promise).toBe(false);
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('loads nothing without roles', async () => {
        const { promise, dispatch } = run([]);

        expect(await promise).toBe(false);
        expect(dispatch).not.toHaveBeenCalled();
    });

    it('refetches the details once for a role they miss', async () => {
        const { promise, dispatch } = run([helpdesk], { details: [owner], refetchedDetails: [owner, helpdesk] });

        expect(await promise).toBe(true);
        expect(dispatch).toHaveBeenCalledWith({ type: 'roleDetails', options: { cache: CacheType.None } });
    });

    it('does not refetch when the cached details have every role', async () => {
        const { promise, dispatch } = run([owner]);
        await promise;

        expect(dispatch).toHaveBeenCalledTimes(2);
    });

    it('throws when a role is still missing after the refetch', async () => {
        await expect(run([helpdesk], { details: [owner] }).promise).rejects.toThrow("Admin roles couldn't be loaded");
    });
});
