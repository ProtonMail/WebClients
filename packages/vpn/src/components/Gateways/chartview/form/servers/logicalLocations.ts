import { getLocationId } from '../../../../../functions/gatewayHelpers';
import type { Gateway, GatewayLocation, GatewayLogical } from '../../../../../types/Gateway';
import { isLogicalDeleted } from '../../../isLogicalDeleted';

const getLogicalLocationId = (logical: GatewayLogical, locations: readonly GatewayLocation[]) => {
    const location =
        locations.find(({ Country, City }) => Country === logical.ExitCountry && City === logical.City) ??
        locations.find(({ Country }) => Country === logical.ExitCountry);

    return location ? getLocationId(location) : undefined;
};

export const groupLiveLogicalsByLocation = (
    gateway: Gateway,
    locations: readonly GatewayLocation[]
): Record<string, GatewayLogical[]> => {
    const groups: Record<string, GatewayLogical[]> = {};

    (gateway.Logicals ?? []).forEach((logical) => {
        if (isLogicalDeleted(logical)) {
            return;
        }

        const locationId = getLogicalLocationId(logical, locations);

        if (locationId) {
            groups[locationId] = [...(groups[locationId] ?? []), logical];
        }
    });

    return groups;
};
