import { USER_ROLES } from '@proton/shared/lib/constants';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import type { UserModel } from '@proton/shared/lib/interfaces/User';

import { getModelState } from '../testing/getModelState';
import { userFulfilled } from '../user';
import { memberReducer } from './index';

const reduce = memberReducer.member;
const user = (Role: USER_ROLES) => ({ Role }) as UserModel;

describe('member', () => {
    it('fetches the member again once the user is in an organization', () => {
        const state = reduce(getModelState({} as Member), userFulfilled(user(USER_ROLES.ADMIN_ROLE)));

        expect(state.meta).toMatchObject({ fetchedAt: 0, fetchedEphemeral: undefined });
    });

    it('keeps the empty member while the user is not in an organization', () => {
        const state = reduce(getModelState({} as Member), userFulfilled(user(USER_ROLES.FREE_ROLE)));

        expect(state.meta.fetchedAt).not.toBe(0);
    });

    it('empties the member once the user left the organization', () => {
        const state = reduce(getModelState({ ID: 'member-id' } as Member), userFulfilled(user(USER_ROLES.FREE_ROLE)));

        expect(state.value).toEqual({});
    });

    it('keeps the member while the user is in the organization', () => {
        const member = { ID: 'member-id' } as Member;
        const state = reduce(getModelState(member), userFulfilled(user(USER_ROLES.MEMBER_ROLE)));

        expect(state.value).toEqual(member);
        expect(state.meta.fetchedAt).not.toBe(0);
    });
});
