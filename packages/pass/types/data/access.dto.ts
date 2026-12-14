import type { AccessDTO } from '../../lib/access/types';
import type { MaybeNull } from '../utils';
import type { ShareRole } from './shares';

export type ShareRemoveMemberAccessIntent = AccessDTO & { userShareId: string };
export type ShareEditMemberAccessIntent = AccessDTO & {
    userShareId: string;
    /** Omit to keep the current role */
    shareRoleId?: ShareRole;
    expireTime?: MaybeNull<number>;
    /** Only accepted by the backend when the resulting role is `ShareRole.READ` */
    hideSensitiveContent?: boolean;
};
export type ShareBulkEditExpirationIntent = AccessDTO & { expireTime: MaybeNull<number> };
