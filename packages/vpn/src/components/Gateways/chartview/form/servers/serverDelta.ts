import { getTotalAdded } from '../../../../../functions/gatewayHelpers';
import type { Gateway, GatewayLocation } from '../../../../../types/Gateway';
import { groupLiveLogicalsByLocation } from './logicalLocations';

type Quantities = Record<string, number>;

const addedOnTop = (picked: Quantities = {}, held: Quantities = {}): Quantities =>
    Object.fromEntries(
        Object.entries(picked).map(([location, count]) => [location, Math.max(0, count - (held[location] ?? 0))])
    );

export interface ServerDelta {
    added: Quantities;
    removed: Quantities;
    addedTotal: number;
    removedTotal: number;
    net: number;
}

export const serverDelta = (picked: Quantities = {}, held: Quantities = {}): ServerDelta => {
    const added = addedOnTop(picked, held);
    const removed = addedOnTop(held, picked);
    const addedTotal = getTotalAdded(added);
    const removedTotal = getTotalAdded(removed);

    return { added, removed, addedTotal, removedTotal, net: addedTotal - removedTotal };
};

export const getRemovedLogicalIds = (
    gateway: Gateway,
    removed: Quantities,
    locations: readonly GatewayLocation[]
): string[] =>
    Object.entries(groupLiveLogicalsByLocation(gateway, locations)).flatMap(([locationId, logicals]) =>
        [
            ...logicals.filter((logical) => !logical.Servers?.length),
            ...logicals.filter((logical) => logical.Servers?.length),
        ]
            .slice(0, removed[locationId] ?? 0)
            .map(({ ID }) => ID)
    );
