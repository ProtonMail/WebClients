import type { ShareGetResponse } from '../../types/api/pass';
import { ShareRole } from '../../types/data/shares';
import { createTestShare } from '../../utils/tests/fixtures/shares';
import { hasShareChanged } from './share.predicates';

const incoming = (overrides: Partial<ShareGetResponse> = {}): ShareGetResponse =>
    ({
        Owner: false,
        ShareRoleID: ShareRole.READ,
        Shared: false,
        TargetMembers: 1,
        NewUserInvitesReady: 0,
        TargetMaxMembers: 10,
        CanAutoFill: undefined,
        Flags: 0,
        AddressID: undefined,
        GroupID: null,
        Permission: 0,
        ExpireTime: null,
        ...overrides,
    }) as ShareGetResponse;

describe('hasShareChanged', () => {
    test('is false when nothing differs', () => {
        const current = createTestShare();
        expect(hasShareChanged(current, incoming())).toBe(false);
    });

    test('is true when a tracked field actually differs', () => {
        const current = createTestShare();
        expect(hasShareChanged(current, incoming({ Shared: true }))).toBe(true);
    });

    test('is false when expireTime is null and the API omits ExpireTime (undefined)', () => {
        const current = createTestShare({ expireTime: null });
        const { ExpireTime, ...rest } = incoming();
        expect(hasShareChanged(current, rest as ShareGetResponse)).toBe(false);
    });

    test('is true when expireTime actually changes', () => {
        const current = createTestShare({ expireTime: null });
        expect(hasShareChanged(current, incoming({ ExpireTime: 123 }))).toBe(true);
    });
});
