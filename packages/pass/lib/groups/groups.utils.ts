import { hasBit } from '@proton/shared/lib/helpers/bitset';

import type { Group } from './groups.types';
import { GroupMemberVisibility } from './groups.types';

/** Mirrors the backend rule for listing members of a group of the user's organization.
 * `GROUP_MEMBERS` also requires an active membership, which the client cannot check. */
export const canListGroupMembers = (group: Group, isOrgAdmin: boolean): boolean =>
    isOrgAdmin ||
    hasBit(group.memberVisibility, GroupMemberVisibility.ORG_MEMBERS) ||
    hasBit(group.memberVisibility, GroupMemberVisibility.GROUP_MEMBERS);
