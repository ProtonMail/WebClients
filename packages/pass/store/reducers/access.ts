import type { Action, Reducer } from 'redux';

import { toShareAccessKey } from '../../lib/access/access.utils';
import type { AccessItem } from '../../lib/access/types';
import { ShareRole } from '../../types/data/shares';
import type { Maybe, MaybeNull } from '../../types/utils';
import { partialMerge } from '../../utils/object/merge';
import {
    getShareAccessOptions,
    shareBulkEditExpirationSuccess,
    shareEditMemberAccessSuccess,
    shareRemoveMemberAccessSuccess,
} from '../actions/creators/access';
import { inviteRemoveSuccess, newUserInvitePromoteSuccess, newUserInviteRemoveSuccess } from '../actions/creators/invite';
import { vaultTransferOwnershipSuccess } from '../actions/creators/vault';

export type AccessState = { [accessKey: string]: Maybe<AccessItem> };

const updateAccess = (state: AccessState) => (accessKey: string, update: Partial<AccessItem>) => {
    const access = state[accessKey];
    if (!access) return state;

    return partialMerge(state, { [accessKey]: update });
};

export const access: Reducer<AccessState> = (state = {}, action: Action) => {
    if (getShareAccessOptions.success.match(action)) return partialMerge(state, action.payload);

    if (vaultTransferOwnershipSuccess.match(action)) {
        const { userShareId } = action.payload;
        const accessKey = toShareAccessKey(action.payload);

        return updateAccess(state)(accessKey, {
            members: (state[accessKey]?.members ?? []).map((member) => {
                if (member.owner) return { ...member, owner: false };
                if (member.shareId === userShareId) return { ...member, owner: true };
                return member;
            }),
        });
    }

    if (newUserInvitePromoteSuccess.match(action)) {
        const { invites, newUserInvites } = action.payload;
        const accessKey = toShareAccessKey(action.payload);

        return updateAccess(state)(accessKey, { invites, newUserInvites });
    }

    if (inviteRemoveSuccess.match(action)) {
        const { inviteId } = action.payload;
        const accessKey = toShareAccessKey(action.payload);

        return updateAccess(state)(accessKey, {
            invites: (state[accessKey]?.invites ?? []).filter((invite) => invite.inviteId !== inviteId),
        });
    }

    if (newUserInviteRemoveSuccess.match(action)) {
        const { newUserInviteId } = action.payload;
        const accessKey = toShareAccessKey(action.payload);

        return updateAccess(state)(accessKey, {
            newUserInvites: (state[accessKey]?.newUserInvites ?? []).filter((invite) => invite.newUserInviteId !== newUserInviteId),
        });
    }

    if (shareEditMemberAccessSuccess.match(action)) {
        const { userShareId, shareRoleId, expireTime, hideSensitiveContent } = action.payload;
        const accessKey = toShareAccessKey(action.payload);

        let expireTimeUpdate: { expireTime?: MaybeNull<number> } = {};
        if (shareRoleId === ShareRole.MANAGER) expireTimeUpdate = { expireTime: null };
        else if (expireTime !== undefined) expireTimeUpdate = { expireTime };

        return updateAccess(state)(accessKey, {
            members: (state[accessKey]?.members ?? []).map((member) => {
                if (member.shareId !== userShareId) return member;
                if (shareRoleId === undefined || shareRoleId === member.shareRoleId) {
                    return {
                        ...member,
                        ...expireTimeUpdate,
                        hideSensitiveContent: hideSensitiveContent ?? member.hideSensitiveContent,
                    };
                }

                /** The backend clears `HIDE_SENSITIVE_CONTENT` when the role changes, unless it is sent along */
                return { ...member, shareRoleId, hideSensitiveContent: hideSensitiveContent ?? false, ...expireTimeUpdate };
            }),
        });
    }

    if (shareBulkEditExpirationSuccess.match(action)) {
        const { userShareIds, expireTime } = action.payload;
        const accessKey = toShareAccessKey(action.payload);
        const targets = new Set(userShareIds);

        return updateAccess(state)(accessKey, {
            members: (state[accessKey]?.members ?? []).map((member) => (targets.has(member.shareId) ? { ...member, expireTime } : member)),
        });
    }

    if (shareRemoveMemberAccessSuccess.match(action)) {
        const { userShareId } = action.payload;
        const accessKey = toShareAccessKey(action.payload);

        return updateAccess(state)(accessKey, {
            members: (state[accessKey]?.members ?? []).filter(({ shareId }) => shareId !== userShareId),
        });
    }

    return state;
};
