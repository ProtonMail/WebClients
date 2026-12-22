import {
    createOrganizationRole,
    deleteOrganizationRole as deleteOrganizationRoleConfig,
    updateOrganizationRole,
} from '@proton/shared/lib/api/organizationRoles';
import {
    type OrganizationRoleDetail,
    PERMISSION_FLAGS,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import {
    createCustomOrganizationRole,
    deleteOrganizationRole,
    duplicateOrganizationRole,
    updateCustomOrganizationRole,
} from './actions';
import { roleDetailCreated, roleDetailDeleted, roleDetailUpdated } from './index';

const buildDetail = (name: string, permissions: string[] = []) =>
    ({
        Role: { OrganizationRoleID: name, Type: ROLE_TYPE.CUSTOM, Name: name, Description: 'Description' },
        Permissions: permissions,
    }) as OrganizationRoleDetail;

const catalog = [
    { Permission: 'account.user.read', PermissionFlags: 0 as PERMISSION_FLAGS },
    { Permission: 'account.role.read', PermissionFlags: PERMISSION_FLAGS.CANNOT_ASSIGN_TO_CUSTOM_ROLE },
];

const helpdesk = buildDetail('Helpdesk', ['account.user.read', 'account.role.read']);

const run = (api: any, list: OrganizationRoleDetail[]) => {
    const dispatch = vi.fn().mockResolvedValueOnce(list);
    const promise = duplicateOrganizationRole({ detail: helpdesk, catalog })(dispatch, () => ({}) as any, {
        api,
    } as any);
    return { promise, dispatch };
};

describe('duplicateOrganizationRole', () => {
    it('posts a copy with a free name and the permissions a custom role can hold, then adds it to the list', async () => {
        const created = buildDetail('Copy of Helpdesk 2', ['account.user.read']);
        const api = vi.fn().mockResolvedValue({ RoleDetail: created });

        const { promise, dispatch } = run(api, [helpdesk, buildDetail('Copy of Helpdesk')]);

        await promise;
        expect(api).toHaveBeenCalledTimes(1);
        expect(api).toHaveBeenCalledWith(
            createOrganizationRole({
                Name: 'Copy of Helpdesk 2',
                Description: 'Description',
                Permissions: ['account.user.read'],
            })
        );
        // The fresh list used for the name, then the created role added to it
        expect(dispatch).toHaveBeenCalledTimes(2);
        expect(dispatch).toHaveBeenLastCalledWith(roleDetailCreated(created));
    });

    it('throws API errors and adds nothing to the list', async () => {
        const error = { status: 422, data: { Code: 2500, Error: 'Name taken' } };
        const api = vi.fn().mockRejectedValue(error);

        const { promise, dispatch } = run(api, [helpdesk]);

        await expect(promise).rejects.toBe(error);
        expect(api).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledTimes(1);
    });
});

describe('deleteOrganizationRole', () => {
    it('deletes the role, then removes it from the list', async () => {
        const api = vi.fn().mockResolvedValue({});
        const dispatch = vi.fn();

        await deleteOrganizationRole('role-id')(dispatch, () => ({}) as any, { api } as any);

        expect(api).toHaveBeenCalledWith(deleteOrganizationRoleConfig('role-id'));
        expect(dispatch).toHaveBeenCalledTimes(1);
        expect(dispatch).toHaveBeenCalledWith(roleDetailDeleted('role-id'));
    });

    it('throws API errors and keeps the role in the list', async () => {
        const error = { status: 422 };
        const api = vi.fn().mockRejectedValue(error);
        const dispatch = vi.fn();

        await expect(deleteOrganizationRole('role-id')(dispatch, () => ({}) as any, { api } as any)).rejects.toBe(
            error
        );
        expect(dispatch).not.toHaveBeenCalled();
    });
});

describe('createCustomOrganizationRole and updateCustomOrganizationRole', () => {
    const fields = {
        name: '  Helpdesk ',
        description: ' ',
        permissions: ['account.user.update', 'account.user.read', 'account.user.read'],
    };
    const payload = {
        Name: 'Helpdesk',
        Description: null,
        Permissions: ['account.user.read', 'account.user.update'],
    };

    it('posts the trimmed name, no empty description and sorted permissions, then adds the role', async () => {
        const created = buildDetail('Helpdesk');
        const api = vi.fn().mockResolvedValue({ RoleDetail: created });
        const dispatch = vi.fn();

        const result = await createCustomOrganizationRole(fields)(dispatch, () => ({}) as any, { api } as any);

        expect(result).toBe(created);
        expect(api).toHaveBeenCalledWith(createOrganizationRole(payload));
        expect(dispatch).toHaveBeenCalledWith(roleDetailCreated(created));
    });

    it('puts the whole role, then replaces it in the list', async () => {
        const updated = buildDetail('Helpdesk');
        const api = vi.fn().mockResolvedValue({ RoleDetail: updated });
        const dispatch = vi.fn();

        await updateCustomOrganizationRole({ roleID: 'role-id', ...fields })(dispatch, () => ({}) as any, {
            api,
        } as any);

        expect(api).toHaveBeenCalledWith(updateOrganizationRole('role-id', payload));
        expect(dispatch).toHaveBeenCalledWith(roleDetailUpdated(updated));
    });

    it('throws API errors and leaves the list as it is', async () => {
        const error = { status: 422, data: { Code: 2500 } };
        const api = vi.fn().mockRejectedValue(error);
        const dispatch = vi.fn();

        await expect(
            updateCustomOrganizationRole({ roleID: 'role-id', ...fields })(dispatch, () => ({}) as any, {
                api,
            } as any)
        ).rejects.toBe(error);
        expect(dispatch).not.toHaveBeenCalled();
    });
});
