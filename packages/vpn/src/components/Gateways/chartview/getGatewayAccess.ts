import { SERVER_FEATURES } from '@proton/shared/lib/constants';
import isTruthy from '@proton/utils/isTruthy';

import type { GatewayGroup, GatewayLogical, GatewayUser } from '../../../types/Gateway';

export type GatewayAccessRule =
    | { type: 'organization' }
    | { type: 'restricted'; groups: GatewayGroup[]; users: GatewayUser[] };

/**
 * Who can access the gateway. IDs that match no known group or user are ignored, so a restricted
 * gateway listing only unknown IDs counts as listing nobody.
 */
export const getGatewayAccess = (
    logical: GatewayLogical,
    users: readonly GatewayUser[],
    groups: readonly GatewayGroup[]
): GatewayAccessRule => {
    const listedGroups = logical.Groups.map((id) => groups.find(({ GroupID }) => GroupID === id)).filter(isTruthy);
    const listedUsers = logical.Users.map((id) => users.find(({ ID }) => ID === id)).filter(isTruthy);

    if (
        (logical.Features & SERVER_FEATURES.DOUBLE_RESTRICTION) === 0 ||
        (!listedGroups.length && !listedUsers.length)
    ) {
        return { type: 'organization' };
    }

    return { type: 'restricted', groups: listedGroups, users: listedUsers };
};
