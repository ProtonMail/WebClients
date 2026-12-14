import { ShareFlags, ShareRole } from '../../types/data/shares';
import { AccessTarget } from '../access/types';
import { exposeApi } from '../api/api';
import { editMemberAccess, loadVaultMembers } from './share.requests';

const api = vi.fn();
exposeApi(api as any);

describe('editMemberAccess', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        api.mockResolvedValue({});
    });

    const base = { shareId: 'share1', userShareId: 'user1', target: AccessTarget.Vault, shareRoleId: ShareRole.WRITE };

    test("omits `ExpireTime` when not explicitly provided, preserving the member's existing expiration", async () => {
        await editMemberAccess(base);

        expect(api).toHaveBeenCalledWith(expect.objectContaining({ data: { ShareRoleID: ShareRole.WRITE } }));
    });

    test('sends `ExpireTime` when explicitly set', async () => {
        await editMemberAccess({ ...base, expireTime: 123 });

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({ data: { ShareRoleID: ShareRole.WRITE, ExpireTime: 123 } })
        );
    });

    test('sends `ExpireTime: 0` to remove an expiration, as the API ignores `null`', async () => {
        await editMemberAccess({ ...base, expireTime: null });

        expect(api).toHaveBeenCalledWith(
            expect.objectContaining({ data: { ShareRoleID: ShareRole.WRITE, ExpireTime: 0 } })
        );
    });

    test('omits `ShareRoleID` when only the expiration changes', async () => {
        const { shareRoleId, ...expirationOnly } = base;
        await editMemberAccess({ ...expirationOnly, expireTime: 123 });

        expect(api).toHaveBeenCalledWith(expect.objectContaining({ data: { ExpireTime: 123 } }));
    });

    test.each([true, false])('sends only `HideSensitiveContent: %s` when toggling hidden passwords', async (hide) => {
        const { shareRoleId, ...hideOnly } = base;
        await editMemberAccess({ ...hideOnly, hideSensitiveContent: hide });

        expect(api).toHaveBeenCalledWith(expect.objectContaining({ data: { HideSensitiveContent: hide } }));
    });
});

describe('loadVaultMembers', () => {
    const response = (extra: { Flags?: number }) => ({
        Shares: [
            {
                ShareID: 'user1',
                UserName: 'Viewer',
                UserEmail: 'viewer@example.com',
                Owner: false,
                TargetType: 1,
                TargetID: 'vault1',
                Permission: 0,
                ShareRoleID: ShareRole.READ,
                ExpireTime: null,
                CreateTime: 0,
                IsGroupShare: false,
                ...extra,
            },
        ],
    });

    test.each([
        ['set', { Flags: ShareFlags.HIDE_SENSITIVE_CONTENT }, true],
        ['set alongside other flags', { Flags: ShareFlags.HIDDEN | ShareFlags.HIDE_SENSITIVE_CONTENT }, true],
        ['not set', { Flags: ShareFlags.HIDDEN }, false],
        ['not returned by the backend', {}, false],
    ])('maps `hideSensitiveContent` when the flag is %s', async (_, extra, expected) => {
        api.mockResolvedValue(response(extra));
        const [member] = await loadVaultMembers('share1');

        expect(member.hideSensitiveContent).toBe(expected);
    });
});
