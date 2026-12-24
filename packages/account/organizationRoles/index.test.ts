import type { OrganizationRole, OrganizationRoleDetail } from '@proton/shared/lib/interfaces/OrganizationRole';

import { roleDetailCreated, roleDetailDeleted, roleDetailUpdated, roleDetailsLoaded } from '../organizationRoleDetails';
import { organizationRolesReducer } from './index';

const role = (OrganizationRoleID: string, Name = OrganizationRoleID) =>
    ({ OrganizationRoleID, Name }) as OrganizationRole;
const detail = (Role: OrganizationRole) => ({ Role }) as OrganizationRoleDetail;
const state = (value: OrganizationRole[] | undefined) =>
    ({ value, error: undefined, meta: { fetchedAt: 0, fetchedEphemeral: undefined } }) as any;
const reducer = organizationRolesReducer.organizationRoles;

describe('organizationRoles after a change on the Admin roles page', () => {
    it('adds a created role once', () => {
        const created = reducer(state([role('a')]), roleDetailCreated(detail(role('b'))));
        expect(created.value).toEqual([role('a'), role('b')]);
        expect(reducer(created, roleDetailCreated(detail(role('b')))).value).toEqual([role('a'), role('b')]);
    });

    it('replaces an updated role in place', () => {
        const updated = reducer(state([role('a'), role('b')]), roleDetailUpdated(detail(role('a', 'Renamed'))));
        expect(updated.value).toEqual([role('a', 'Renamed'), role('b')]);
    });

    it('removes a deleted role', () => {
        expect(reducer(state([role('a'), role('b')]), roleDetailDeleted('a')).value).toEqual([role('b')]);
    });

    it('takes over the roles of reloaded details, which another admin may have changed', () => {
        expect(reducer(state([role('a')]), roleDetailsLoaded([detail(role('b'))])).value).toEqual([role('b')]);
    });

    it('stays unloaded until the roles are fetched', () => {
        expect(reducer(state(undefined), roleDetailsLoaded([detail(role('a'))])).value).toBeUndefined();
        expect(reducer(state(undefined), roleDetailCreated(detail(role('a')))).value).toBeUndefined();
        expect(reducer(state(undefined), roleDetailUpdated(detail(role('a')))).value).toBeUndefined();
        expect(reducer(state(undefined), roleDetailDeleted('a')).value).toBeUndefined();
    });
});
