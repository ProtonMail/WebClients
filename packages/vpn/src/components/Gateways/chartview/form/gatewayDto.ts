import { SERVER_FEATURES } from '@proton/shared/lib/constants';

import type { GatewayDto, GatewayModel } from '../../../../types/Gateway';

/** Servers picked per location, counting the deleted servers picked again */
export const mergeQuantities = ({
    quantities = {},
    unassignedIpQuantities,
}: Pick<GatewayDto, 'quantities' | 'unassignedIpQuantities'>) => {
    const merged: Record<string, number> = {};

    [quantities, unassignedIpQuantities].forEach((counts) =>
        Object.entries(counts).forEach(([locationId, count]) => {
            if (count > 0) {
                merged[locationId] = (merged[locationId] ?? 0) + count;
            }
        })
    );

    return merged;
};

export const toGatewayModel = (model: GatewayDto): GatewayModel => {
    const restricted = (model.features & SERVER_FEATURES.DOUBLE_RESTRICTION) !== 0;

    return {
        Name: model.name,
        Features: model.features,
        Quantities: mergeQuantities(model),
        UserIds: restricted ? (model.userIds ?? []) : null,
        GroupIds: restricted ? (model.groupIds ?? []) : null,
    };
};
