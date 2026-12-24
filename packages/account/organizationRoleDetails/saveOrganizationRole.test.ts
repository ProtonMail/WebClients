import type { Mock } from 'vitest';

import {
    type OrganizationRoleDetail,
    PERMISSION_FLAGS,
    ROLE_SOURCE,
    ROLE_TYPE,
} from '@proton/shared/lib/interfaces/OrganizationRole';

import {
    changeGroupsRole,
    changeUsersRole,
    provideOrgKeyToRoleHolders,
    saveOrganizationRole,
} from './saveOrganizationRole';

vi.mock('../groups', () => ({
    updateGroupRoles: vi.fn((args) => ({ type: 'updateGroupRoles', args })),
}));
vi.mock('../groupMembers', () => ({
    groupMembersThunk: vi.fn(({ groupId }) => ({ type: 'groupMembers', groupId })),
    selectGroupMembers: (state: any) => state.groupMembers,
}));
vi.mock('../members', () => ({
    membersThunk: vi.fn(() => ({ type: 'members' })),
    getMemberRoles: vi.fn(({ member }) => ({ type: 'memberRoles', member })),
    invalidateMembersRoles: vi.fn((payload) => ({ type: 'invalidate', payload })),
}));
vi.mock('../members/actions', () => ({
    getMembersByEmail: (members: any[]) => new Map(members.map((member) => [member.Email, member])),
    provideOrgKeyAccessToGroupMembers: vi.fn((args) => ({ type: 'promote', args })),
    assignMemberRoles: vi.fn((args) => ({ type: 'assign', args })),
    provideOrgKeyAccessToMember: vi.fn((args) => ({ type: 'promoteMember', args })),
}));

const buildDetail = (name: string, permissions: string[] = []) =>
    ({
        Role: { OrganizationRoleID: name, Type: ROLE_TYPE.CUSTOM, Name: name, Description: 'Description' },
        Permissions: permissions,
    }) as OrganizationRoleDetail;

describe('changeGroupsRole', () => {
    const alice = { ID: 'alice', Email: 'alice@example.com' };
    const groupMembersByGroup: Record<string, object> = {
        it: { m1: { ID: 'm1', Email: 'alice@example.com' } },
        pass: {},
    };

    const getDispatch = ({
        failGroup,
        promoteErrors = [],
        failMembers = false,
    }: {
        failGroup?: string;
        promoteErrors?: unknown[];
        failMembers?: boolean;
    }) =>
        vi.fn((action: any) => {
            switch (action.type) {
                case 'updateGroupRoles':
                    return action.args.group.ID === failGroup
                        ? Promise.reject(new Error('Failed'))
                        : Promise.resolve([]);
                case 'groupMembers':
                    return Promise.resolve(groupMembersByGroup[action.groupId]);
                case 'promote':
                    return Promise.resolve({ cancelled: false, errors: promoteErrors });
                case 'members':
                    return failMembers ? Promise.reject(new Error('Offline')) : Promise.resolve([alice]);
                default:
                    return undefined;
            }
        });

    const run = (added: boolean, groupIDs: string[], options: Parameters<typeof getDispatch>[0] = {}) => {
        const dispatch = getDispatch(options);
        const promise = changeGroupsRole({ roleID: 'role', groupIDs, added, api: vi.fn() })(
            dispatch as any,
            () => ({}) as any,
            {} as any
        );
        return { promise, dispatch };
    };

    const getActions = (dispatch: ReturnType<typeof vi.fn>) => dispatch.mock.calls.map(([action]) => action);

    const getGroupUpdates = (dispatch: ReturnType<typeof vi.fn>) =>
        getActions(dispatch)
            .filter(({ type }) => type === 'updateGroupRoles')
            .map(({ args }) => [args.group.ID, [...args.currentRoleIds], [...args.desiredRoleIds]]);

    it('removes the role, one group at a time, then refreshes the roles of their members', async () => {
        const { promise, dispatch } = run(false, ['it', 'pass']);

        expect(await promise).toEqual({ failedIDs: [], errors: [] });
        expect(getGroupUpdates(dispatch)).toEqual([
            ['it', ['role'], []],
            ['pass', ['role'], []],
        ]);
        expect(dispatch).toHaveBeenCalledWith({ type: 'invalidate', payload: { members: [alice] } });
    });

    it('tries every group when a removal fails, and reports the ones that failed', async () => {
        const { promise, dispatch } = run(false, ['it', 'pass'], { failGroup: 'it' });

        const result = await promise;
        expect(result.failedIDs).toEqual(['it']);
        expect(result.errors).toHaveLength(1);
        expect(getGroupUpdates(dispatch).map(([id]) => id)).toEqual(['it', 'pass']);
    });

    it('adds the role, one group at a time, without giving the organization key', async () => {
        const { promise, dispatch } = run(true, ['it', 'pass']);

        expect(await promise).toEqual({ failedIDs: [], errors: [] });
        expect(getGroupUpdates(dispatch)).toEqual([
            ['it', [], ['role']],
            ['pass', [], ['role']],
        ]);
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'promote' }));
        expect(dispatch).toHaveBeenCalledWith({ type: 'invalidate', payload: { members: [alice] } });
    });

    it('reports the groups that could not get the role and goes on with the others', async () => {
        const { promise, dispatch } = run(true, ['it', 'pass'], { failGroup: 'it' });

        const result = await promise;
        expect(result.failedIDs).toEqual(['it']);
        expect(result.errors).toHaveLength(1);
        expect(getGroupUpdates(dispatch).map(([id]) => id)).toEqual(['it', 'pass']);
    });

    it('still reports success when the members could not be reloaded for the Users page', async () => {
        const { promise, dispatch } = run(true, ['it'], { failMembers: true });

        expect(await promise).toEqual({ failedIDs: [], errors: [] });
        expect(dispatch).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'invalidate' }));
    });
});

describe('changeUsersRole', () => {
    const aaron = { ID: 'aaron' };
    const bella = { ID: 'bella' };
    // Aaron has the Pass Admin role directly, and Security Admin through a group
    const aaronRoles = [
        { Role: { OrganizationRoleID: 'pass-admin' }, Source: ROLE_SOURCE.USER },
        { Role: { OrganizationRoleID: 'security-admin' }, Source: ROLE_SOURCE.GROUP },
    ];

    const run = (added: boolean, memberIDs: string[], failAssign?: string) => {
        const dispatch = vi.fn((action: any) => {
            switch (action.type) {
                case 'members':
                    return Promise.resolve([aaron, bella]);
                case 'memberRoles':
                    return Promise.resolve(action.member.ID === 'aaron' ? aaronRoles : []);
                case 'assign':
                    return action.args.member.ID === failAssign
                        ? Promise.reject(new Error('Failed'))
                        : Promise.resolve({ changed: true });
                default:
                    return Promise.resolve();
            }
        });
        const promise = changeUsersRole({ roleID: 'role', memberIDs, added, api: vi.fn() })(
            dispatch as any,
            () => ({}) as any,
            {} as any
        );
        return { promise, dispatch };
    };

    const actionsOf = (dispatch: Mock, type: string) =>
        dispatch.mock.calls.map(([action]) => action).filter((action) => action.type === type);

    it("adds the role to the member's own roles, leaving the group ones out, without giving the key", async () => {
        const { promise, dispatch } = run(true, ['aaron']);

        expect(await promise).toEqual({ failedIDs: [], errors: [] });
        const [assign] = actionsOf(dispatch, 'assign');
        expect([...assign.args.desiredRoleIds]).toEqual(['pass-admin', 'role']);
        expect(assign.args.currentRoles).toBe(aaronRoles);
        expect(actionsOf(dispatch, 'promoteMember')).toHaveLength(0);
    });

    it('removes the role from a member', async () => {
        const { promise, dispatch } = run(false, ['bella']);

        await promise;
        const [assign] = actionsOf(dispatch, 'assign');
        expect(assign.args.member).toBe(bella);
        expect([...assign.args.desiredRoleIds]).toEqual([]);
    });

    it('tries every member when a removal fails, and reports the ones that failed', async () => {
        const { promise, dispatch } = run(false, ['aaron', 'bella'], 'aaron');

        expect((await promise).failedIDs).toEqual(['aaron']);
        expect(actionsOf(dispatch, 'assign')).toHaveLength(2);
    });

    it('reports the members that could not get the role and goes on with the others', async () => {
        const { promise, dispatch } = run(true, ['aaron', 'bella'], 'aaron');

        expect((await promise).failedIDs).toEqual(['aaron']);
        expect(actionsOf(dispatch, 'assign')).toHaveLength(2);
    });

    it('fails a member that is not in the organization anymore', async () => {
        const { promise } = run(true, ['carol']);

        expect((await promise).failedIDs).toEqual(['carol']);
    });
});

describe('provideOrgKeyToRoleHolders', () => {
    const aaron = { ID: 'aaron' };
    const bella = { ID: 'bella' };
    const groupMembersByGroup: Record<string, object> = {
        it: { m1: { ID: 'm1', Email: 'alice@example.com' } },
        pass: {},
    };

    const run = ({
        groupIDs = [],
        memberIDs = [],
        promoteErrors = [],
        failMember,
        groupMembers = {},
    }: {
        groupIDs?: string[];
        memberIDs?: string[];
        promoteErrors?: unknown[];
        failMember?: string;
        groupMembers?: Record<string, { error: unknown }>;
    }) => {
        const dispatch = vi.fn((action: any) => {
            switch (action.type) {
                case 'groupMembers':
                    return Promise.resolve(groupMembersByGroup[action.groupId]);
                case 'promote':
                    return Promise.resolve({ cancelled: false, errors: promoteErrors });
                case 'members':
                    return Promise.resolve([aaron, bella]);
                case 'promoteMember':
                    return action.args.member.ID === failMember
                        ? Promise.reject(new Error('No key'))
                        : Promise.resolve();
                default:
                    return undefined;
            }
        });
        const promise = provideOrgKeyToRoleHolders({ groupIDs, memberIDs, api: vi.fn() })(
            dispatch as any,
            () => ({ groupMembers }) as any,
            {} as any
        );
        return { promise, dispatch };
    };

    const actionsOf = (dispatch: Mock, type: string) =>
        dispatch.mock.calls.map(([action]) => action).filter((action) => action.type === type);

    it('gives the key to the members of each group, then to each member', async () => {
        const { promise, dispatch } = run({ groupIDs: ['it', 'pass'], memberIDs: ['aaron'] });

        expect(await promise).toEqual({ failedIDs: [], errors: [] });
        expect(actionsOf(dispatch, 'promote').map(({ args }) => args.groupMembers)).toEqual([
            [{ ID: 'm1', Email: 'alice@example.com' }],
            [],
        ]);
        expect(actionsOf(dispatch, 'promoteMember').map(({ args }) => args.member)).toEqual([aaron]);
    });

    it('counts a group whose members could not all get the key as failed', async () => {
        const error = new Error('No key');
        const { promise } = run({ groupIDs: ['it'], promoteErrors: [error] });

        expect(await promise).toEqual({ failedIDs: ['it'], errors: [error] });
    });

    it('counts a group whose members could not be loaded as failed', async () => {
        const error = new Error('Offline');
        // The thunk resolves to no members and keeps the error in the state
        const { promise, dispatch } = run({ groupIDs: ['pass', 'it'], groupMembers: { pass: { error } } });

        expect(await promise).toEqual({ failedIDs: ['pass'], errors: [error] });
        expect(actionsOf(dispatch, 'promote')).toHaveLength(1);
    });

    it('reports the members that could not get the key and goes on with the others', async () => {
        const { promise, dispatch } = run({ memberIDs: ['aaron', 'bella'], failMember: 'aaron' });

        expect((await promise).failedIDs).toEqual(['aaron']);
        expect(actionsOf(dispatch, 'promoteMember')).toHaveLength(2);
    });
});

describe('saveOrganizationRole', () => {
    const custom = buildDetail('Helpdesk', ['account.user.read']);
    const support = buildDetail('Support');
    const roleCatalog = [
        { Permission: 'account.user.read', PermissionFlags: 0 as PERMISSION_FLAGS },
        { Permission: 'account.user.update', PermissionFlags: PERMISSION_FLAGS.REQUIRES_ORG_KEY },
    ];
    const noChanges = { add: [], remove: [], keep: [] };
    const getFields = ({ Role, Permissions }: OrganizationRoleDetail) => ({
        name: Role.Name,
        description: Role.Description ?? '',
        permissions: Permissions,
    });

    /** Runs the thunks it dispatches, and lists the requests that change something, in order */
    const run = ({
        failStep,
        saveError,
        failCatalog = false,
        ...args
    }: Partial<Parameters<typeof saveOrganizationRole>[0]> & {
        failStep?: string;
        saveError?: unknown;
        failCatalog?: boolean;
    }) => {
        const steps: string[] = [];
        const step = (name: string) => {
            steps.push(name);
            return name === failStep ? Promise.reject(new Error('Failed')) : Promise.resolve([]);
        };
        const api = vi.fn(({ method, url, data }: any) => {
            if (url.endsWith('/catalog')) {
                return failCatalog ? Promise.reject(new Error('Offline')) : Promise.resolve({ Catalog: roleCatalog });
            }
            if (method === 'get') {
                return Promise.resolve({ RoleDetails: [custom, support], Total: 2 });
            }
            steps.push(method === 'post' ? 'create' : 'update');
            const { Name, Description, Permissions } = data;
            return saveError
                ? Promise.reject(saveError)
                : Promise.resolve({
                      RoleDetail: { Role: { ...custom.Role, Name, Description }, Permissions },
                  });
        });
        const state = {
            organizationRoleDetails: { value: undefined, meta: {} },
            permissionCatalog: { value: undefined, meta: {} },
            groupMembers: {},
        };
        const dispatch: any = (action: any) => {
            if (typeof action === 'function') {
                return action(dispatch, () => state, { api });
            }
            switch (action.type) {
                case 'updateGroupRoles':
                    return step(`${action.args.desiredRoleIds.size ? 'add' : 'remove'} ${action.args.group.ID}`);
                case 'assign':
                    return step(`${action.args.desiredRoleIds.size ? 'add' : 'remove'} ${action.args.member.ID}`);
                case 'members':
                    return Promise.resolve([{ ID: 'aaron' }, { ID: 'bella' }]);
                case 'memberRoles':
                    return Promise.resolve([]);
                case 'groupMembers':
                    return Promise.resolve({ m1: { ID: 'm1' } });
                case 'promote':
                    steps.push('group key');
                    return Promise.resolve({ cancelled: false, errors: [] });
                case 'promoteMember':
                    return step(`key ${action.args.member.ID}`);
                default:
                    return action;
            }
        };
        const current = 'current' in args ? args.current : custom;
        const promise = dispatch(
            saveOrganizationRole({
                current,
                canEdit: true,
                fields: getFields(current ?? custom),
                groups: noChanges,
                users: noChanges,
                ...args,
            })
        );
        const getListLoads = () => api.mock.calls.filter(([{ url }]) => url.endsWith('/details')).length;
        return { promise, steps, getListLoads };
    };

    it('creates a role, then gives it to its holders', async () => {
        const { promise, steps } = run({
            current: undefined,
            fields: { name: 'Pass Admin', description: '', permissions: [] },
            groups: { add: ['it'], remove: [], keep: [] },
        });

        expect(await promise).toEqual({ status: 'saved', failedIDs: [], errors: [] });
        expect(steps).toEqual(['create', 'add it']);
    });

    it('removes, then saves the role, then adds, then gives the organization key', async () => {
        const { promise, steps } = run({
            fields: { ...getFields(custom), permissions: ['account.user.read', 'account.user.update'] },
            groups: { add: ['it'], remove: ['pass'], keep: [] },
            users: { add: ['bella'], remove: ['aaron'], keep: [] },
        });

        expect(await promise).toEqual({ status: 'saved', failedIDs: [], errors: [] });
        expect(steps).toEqual(['remove pass', 'remove aaron', 'update', 'add it', 'add bella', 'group key']);
    });

    it('gives the organization key to those who keep the role when it starts to need it', async () => {
        const { promise, steps } = run({
            fields: { ...getFields(custom), permissions: ['account.user.read', 'account.user.update'] },
            groups: { add: [], remove: [], keep: ['it'] },
            users: { add: ['bella'], remove: [], keep: ['aaron'] },
        });

        expect(await promise).toEqual({ status: 'saved', failedIDs: [], errors: [] });
        expect(steps).toEqual(['update', 'add bella', 'group key', 'key aaron']);
    });

    it('gives those who keep the role no key when it already needed it', async () => {
        const sensitive = buildDetail('Helpdesk', ['account.user.update']);
        const { promise, steps } = run({
            current: sensitive,
            fields: { ...getFields(sensitive), description: 'New' },
            users: { add: [], remove: [], keep: ['aaron'] },
        });

        await promise;
        expect(steps).toEqual(['update']);
    });

    it.each([
        ['only the holders changed', { current: custom }],
        ['the role may not be edited', { current: custom, canEdit: false, fields: getFields(support) }],
    ])('leaves the role as it is when %s', async (_, args) => {
        const { promise, steps } = run({ ...args, groups: { add: ['it'], remove: [], keep: [] } });

        expect(await promise).toEqual({ status: 'saved', failedIDs: [], errors: [] });
        expect(steps).toEqual(['add it']);
    });

    it('checks the name before removing anyone, ignoring case', async () => {
        const { promise, steps } = run({
            fields: { ...getFields(custom), name: 'support' },
            groups: { add: [], remove: ['it'], keep: [] },
        });

        expect(await promise).toEqual({ status: 'nameTaken', removed: false });
        expect(steps).toEqual([]);
    });

    it.each([
        ['nameTaken', { status: 422, data: { Code: 2500, Error: 'Name taken' } }],
        ['failed', { status: 500 }],
    ])('adds nobody when the API refuses the role, and refreshes the counts: %s', async (status, saveError) => {
        const { promise, steps, getListLoads } = run({
            fields: { ...getFields(custom), name: 'Service desk' },
            groups: { add: ['it'], remove: ['pass'], keep: [] },
            saveError,
        });

        expect(await promise).toMatchObject({ status, removed: true });
        expect(steps).toEqual(['remove pass', 'update']);
        // Once to check the name, then again since a group lost the role
        expect(getListLoads()).toBe(2);
    });

    it('stops when someone could not lose the role', async () => {
        const { promise, steps } = run({
            fields: { ...getFields(custom), name: 'Service desk' },
            groups: { add: ['it'], remove: ['pass'], keep: [] },
            users: { add: [], remove: ['aaron'], keep: [] },
            failStep: 'remove pass',
        });

        expect(await promise).toEqual({ status: 'removalFailed', failedIDs: ['pass'], errors: [new Error('Failed')] });
        expect(steps).toEqual(['remove pass', 'remove aaron']);
    });

    it('reports who could not get the role, and gives those groups no key', async () => {
        const sensitive = buildDetail('Helpdesk', ['account.user.update']);
        const { promise, steps } = run({
            current: sensitive,
            groups: { add: ['it'], remove: [], keep: [] },
            users: { add: ['bella'], remove: [], keep: [] },
            failStep: 'add it',
        });

        expect(await promise).toEqual({ status: 'saved', failedIDs: ['it'], errors: [new Error('Failed')] });
        expect(steps).toEqual(['add it', 'add bella']);
    });

    it('changes nothing when the catalog could not be loaded, since it tells who needs the key', async () => {
        const { promise, steps } = run({ groups: { add: ['it'], remove: ['pass'], keep: [] }, failCatalog: true });

        expect(await promise).toEqual({ status: 'failed', removed: false, error: new Error('Offline') });
        expect(steps).toEqual([]);
    });
});
