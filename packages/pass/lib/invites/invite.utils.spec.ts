import { ShareRole } from '../../types/data/shares';
import type { InviteFormMemberItem } from '../../types/forms/invite';
import { getInviteExpiration } from './invite.utils';

const member = (role: ShareRole, expirationTime?: number | null): InviteFormMemberItem => ({
    id: `${role}-${expirationTime}`,
    value: { email: 'member@example.com', role, isGroup: false, expirationTime },
});

describe('getInviteExpiration', () => {
    test('is not applicable when every member is a manager', () => {
        expect(getInviteExpiration([member(ShareRole.MANAGER, 123)])).toEqual({
            applicable: false,
            mixed: false,
            value: null,
        });
    });

    test('ignores managers when reading the expiration', () => {
        expect(getInviteExpiration([member(ShareRole.READ, 123), member(ShareRole.MANAGER, null)])).toEqual({
            applicable: true,
            mixed: false,
            value: 123,
        });
    });

    test('treats a missing expiration as none', () => {
        expect(getInviteExpiration([member(ShareRole.WRITE), member(ShareRole.READ, null)])).toEqual({
            applicable: true,
            mixed: false,
            value: null,
        });
    });

    test('is mixed when non-manager members differ', () => {
        expect(getInviteExpiration([member(ShareRole.READ, 123), member(ShareRole.WRITE, null)])).toEqual({
            applicable: true,
            mixed: true,
            value: null,
        });
    });
});
