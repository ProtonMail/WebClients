import { SERVER_FEATURES } from '@proton/shared/lib/constants';

import { getLocationId } from '../../../../functions/gatewayHelpers';
import type { Gateway, GatewayDto, GatewayLocation, GatewayModel } from '../../../../types/Gateway';
import { getGatewayLogicals } from '../getGatewayLogicals';
import { groupLiveLogicalsByLocation } from './servers/logicalLocations';

export const toGatewayDto = (gateway: Gateway, locations: readonly GatewayLocation[]): GatewayDto => {
    const { main } = getGatewayLogicals(gateway);
    const quantities = Object.fromEntries(
        Object.entries(groupLiveLogicalsByLocation(gateway, locations)).map(([locationId, logicals]) => [
            locationId,
            logicals.length,
        ])
    );
    const [firstLocationId] = Object.keys(quantities);

    return {
        name: gateway.Name,
        location: locations.find((candidate) => getLocationId(candidate) === firstLocationId) ?? locations[0],
        features: main.Features,
        userIds: [...(main.Users ?? [])],
        groupIds: [...(main.Groups ?? [])],
        quantities,
        unassignedIpQuantities: {},
    };
};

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

const sameIds = (a: readonly string[] | null, b: readonly string[] | null) =>
    [...(a ?? [])].sort().join() === [...(b ?? [])].sort().join();

export const haveUsersChanged = (before: GatewayDto, after: GatewayDto) =>
    before.features !== after.features ||
    !sameIds(before.userIds, after.userIds) ||
    !sameIds(before.groupIds, after.groupIds);
