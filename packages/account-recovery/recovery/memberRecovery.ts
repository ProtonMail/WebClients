import type { User } from '@proton/shared/lib/interfaces/User';
import { getIsSSOAccount } from '@proton/shared/lib/keys/accountType';
import { isPrivate, isSelf } from '@proton/shared/lib/user/helpers';

export const getIsNonPrivateMemberRecoveryAvailable = (user: User, isMemberResetLinkEnabled: boolean) => {
    const isNonPrivateMember = !isPrivate(user) && !getIsSSOAccount(user);
    return isMemberResetLinkEnabled && isNonPrivateMember && isSelf(user);
};
