import type { AccessDTO } from '../../lib/access/types';
import { AccessTarget } from '../../lib/access/types';
import type { ShareMember } from '../../types/data/invites';
import { ShareRole, ShareType } from '../../types/data/shares';
import { shareEditMemberAccessSuccess } from '../actions/creators/access';
import { type AccessState, access } from './access';

const shareId = 'share-1';
const userShareId = 'user-viewer';

const member = (overrides: Partial<ShareMember> = {}): ShareMember => ({
    createTime: 0,
    email: 'viewer@example.com',
    expireTime: null,
    name: 'Viewer',
    owner: false,
    shareId: userShareId,
    shareRoleId: ShareRole.READ,
    targetId: 'target-1',
    targetType: ShareType.Vault,
    isGroupShare: false,
    hideSensitiveContent: false,
    ...overrides,
});

const state = (expireTime: number | null, overrides: Partial<ShareMember> = {}): AccessState => ({
    [shareId]: { invites: [], newUserInvites: [], members: [member({ expireTime, ...overrides })] },
});

const editPayload = (
    overrides: Partial<AccessDTO> & { shareRoleId?: ShareRole; expireTime?: number | null; hideSensitiveContent?: boolean }
) => ({
    shareId,
    target: AccessTarget.Vault,
    userShareId,
    ...overrides,
});

describe('`access` reducer', () => {
    describe('`shareEditMemberAccessSuccess`', () => {
        test('clears the expiration when the member is promoted to admin', () => {
            const initial = state(123);
            const action = shareEditMemberAccessSuccess('req-1', editPayload({ shareRoleId: ShareRole.MANAGER }));

            const result = access(initial, action);
            expect(result[shareId]?.members[0].expireTime).toBeNull();
        });

        test('keeps the existing expiration on a plain role change that does not touch it', () => {
            const initial = state(123);
            const action = shareEditMemberAccessSuccess('req-1', editPayload({ shareRoleId: ShareRole.WRITE }));

            const result = access(initial, action);
            expect(result[shareId]?.members[0].expireTime).toBe(123);
        });

        test('applies an explicit expiration update on a plain role change', () => {
            const initial = state(123);
            const action = shareEditMemberAccessSuccess('req-1', editPayload({ shareRoleId: ShareRole.WRITE, expireTime: 456 }));

            const result = access(initial, action);
            expect(result[shareId]?.members[0].expireTime).toBe(456);
        });

        test('updates only the expiration when no role is sent, keeping hidden passwords', () => {
            const initial = state(123, { hideSensitiveContent: true });
            const action = shareEditMemberAccessSuccess('req-1', editPayload({ expireTime: 456 }));

            const [result] = access(initial, action)[shareId]?.members ?? [];
            expect(result).toMatchObject({ shareRoleId: ShareRole.READ, expireTime: 456, hideSensitiveContent: true });
        });

        test('clears hidden passwords when the role changes, as the backend does', () => {
            const initial = state(null, { hideSensitiveContent: true });
            const action = shareEditMemberAccessSuccess('req-1', editPayload({ shareRoleId: ShareRole.WRITE }));

            const result = access(initial, action);
            expect(result[shareId]?.members[0].hideSensitiveContent).toBe(false);
        });

        test('keeps hidden passwords when the same role is sent again', () => {
            const initial = state(null, { hideSensitiveContent: true });
            const action = shareEditMemberAccessSuccess('req-1', editPayload({ shareRoleId: ShareRole.READ }));

            const result = access(initial, action);
            expect(result[shareId]?.members[0].hideSensitiveContent).toBe(true);
        });

        test.each([true, false])('sets hidden passwords to %s without touching role or expiration', (hide) => {
            const initial = state(123, { hideSensitiveContent: !hide });
            const action = shareEditMemberAccessSuccess('req-1', editPayload({ hideSensitiveContent: hide }));

            const [result] = access(initial, action)[shareId]?.members ?? [];
            expect(result).toMatchObject({ shareRoleId: ShareRole.READ, expireTime: 123, hideSensitiveContent: hide });
        });

        test('keeps hidden passwords when demoted to viewer with them sent along', () => {
            const initial = state(null, { shareRoleId: ShareRole.WRITE });
            const action = shareEditMemberAccessSuccess('req-1', editPayload({ shareRoleId: ShareRole.READ, hideSensitiveContent: true }));

            const [result] = access(initial, action)[shareId]?.members ?? [];
            expect(result).toMatchObject({ shareRoleId: ShareRole.READ, hideSensitiveContent: true });
        });
    });
});
