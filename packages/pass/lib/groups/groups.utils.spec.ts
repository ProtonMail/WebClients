import { parseGroup } from './groups.parsers';
import type { CoreGroup } from './groups.types';
import { GroupMemberVisibility } from './groups.types';
import { canListGroupMembers } from './groups.utils';

const createGroup = (MemberVisibility?: number) =>
    parseGroup({
        ID: 'group-id',
        Name: 'Group',
        Description: '',
        Address: { Email: 'group@example.com', Keys: [] },
        MemberVisibility,
    } as unknown as CoreGroup);

describe('canListGroupMembers', () => {
    test('org admins can always list members', () => {
        expect(canListGroupMembers(createGroup(0), true)).toBe(true);
    });

    test('non-admins cannot list members hidden to everyone but admins', () => {
        expect(canListGroupMembers(createGroup(0), false)).toBe(false);
    });

    test.each([
        ['org members', GroupMemberVisibility.ORG_MEMBERS],
        ['group members', GroupMemberVisibility.GROUP_MEMBERS],
        ['both', GroupMemberVisibility.ORG_MEMBERS | GroupMemberVisibility.GROUP_MEMBERS],
    ])('non-admins can list members visible to %s', (_, visibility) => {
        expect(canListGroupMembers(createGroup(visibility), false)).toBe(true);
    });

    test('a group without MemberVisibility gets the backend default', () => {
        const group = createGroup();
        expect(group.memberVisibility).toBe(GroupMemberVisibility.GROUP_MEMBERS | GroupMemberVisibility.ORG_MEMBERS);
        expect(canListGroupMembers(group, false)).toBe(true);
    });
});
