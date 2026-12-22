import type { GroupMember as CoreGroupMember } from '@proton/shared/lib/interfaces/GroupMember';

import type { CoreGroup, Group, GroupMember } from './groups.types';
import { GroupMemberVisibility } from './groups.types';

export const parseGroup = (input: CoreGroup): Group => ({
    groupId: input.ID,
    name: input.Name,
    email: input.Address.Email,
    keys: input.Address.Keys,
    organizationId: null,
    memberVisibility: input.MemberVisibility ?? GroupMemberVisibility.GROUP_MEMBERS | GroupMemberVisibility.ORG_MEMBERS,
});

export const parseGroupMember = (input: CoreGroupMember): GroupMember => ({
    email: input.Email,
});
