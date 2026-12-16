import { useMemo, useState } from 'react';

import { c } from 'ttag';

import useApiResult from '@proton/components/hooks/useApiResult';
import { getLocalizedCountryByAbbr } from '@proton/payments/core/countries';
import { SERVER_FEATURES } from '@proton/shared/lib/constants';

import { queryDeletedDedicatedIPs } from '../../../../apis/gateway';
import { getInitialModel, getLocationFromId } from '../../../../functions/gatewayHelpers';
import { useAddedQuantities, useUnassigningAddedQuantities } from '../../../../hooks/useAddedQuantities';
import { useSpecificCountryCount } from '../../../../hooks/useSpecificCountryCount';
import type { DeletedDedicatedIp, Gateway, GatewayDto, GatewayLocation } from '../../../../types/Gateway';
import { useGatewaysChartViewContext } from '../GatewaysChartViewContext';
import { haveUsersChanged, mergeQuantities, toGatewayDto } from './gatewayDto';
import { countSelectedServers } from './gatewayFormSummary';
import { getGatewayNameRules, isGatewayNameValid } from './name/gatewayNameRules';
import { serverDelta } from './servers/serverDelta';

const getCreateModel = (locations: readonly GatewayLocation[]): GatewayDto => {
    const model = getInitialModel(locations);

    return { ...model, features: model.features | SERVER_FEATURES.DOUBLE_RESTRICTION };
};

export const useGatewayForm = (otherGatewayNames: readonly string[], gateway?: Gateway) => {
    const { locations, deletedInCountries, ownedCount, usedCount, countryOptions } = useGatewaysChartViewContext();
    const { loading: deletedIpsLoading, result } = useApiResult<
        { DedicatedIps: DeletedDedicatedIp[] },
        typeof queryDeletedDedicatedIPs
    >(queryDeletedDedicatedIPs, []);
    const deletedDedicatedIPs = result?.DedicatedIps;

    const original = useMemo(() => (gateway ? toGatewayDto(gateway, locations) : undefined), [gateway, locations]);
    const heldQuantities = original?.quantities;

    const [model, setModel] = useState<GatewayDto>(() => original ?? getCreateModel(locations));
    const changeModel = (diff: Partial<GatewayDto>) => setModel((current) => ({ ...current, ...diff }));

    const nameRules = useMemo(
        () => getGatewayNameRules(model.name ?? '', otherGatewayNames),
        [model.name, otherGatewayNames]
    );
    const keepsOriginalName = gateway !== undefined && model.name === gateway.Name;
    const nameValid = keepsOriginalName || isGatewayNameValid(nameRules);

    const remainingCount = ownedCount - usedCount;
    const unassigningCount = useUnassigningAddedQuantities(model);
    const totalAddedCount = useAddedQuantities(model) + unassigningCount;

    const delta = useMemo(() => serverDelta(model.quantities, heldQuantities), [model.quantities, heldQuantities]);
    const specificCountryCount = useSpecificCountryCount(
        { quantities: delta.added },
        remainingCount + delta.removedTotal,
        deletedInCountries
    );
    const overBudget = delta.net > remainingCount - (deletedDedicatedIPs?.length ?? 0);

    const restricted = (model.features & SERVER_FEATURES.DOUBLE_RESTRICTION) !== 0;
    const hasSomeoneToApplyTo = !restricted || (model.groupIds?.length ?? 0) + (model.userIds?.length ?? 0) > 0;

    const hasChanges =
        !original ||
        !keepsOriginalName ||
        delta.addedTotal + delta.removedTotal + unassigningCount > 0 ||
        haveUsersChanged(original, model);

    const incomplete = {
        name: !nameValid,
        servers: totalAddedCount === 0 || overBudget || specificCountryCount > 0,
        users: !hasSomeoneToApplyTo,
    };

    const canReview = hasChanges && !incomplete.name && !incomplete.servers && !incomplete.users;

    const serverCount = countSelectedServers(model);

    const reviewHint = (() => {
        if (!hasChanges) {
            return c('Info').t`Make a change to continue`;
        }

        if (!nameValid) {
            return c('Info').t`Enter a valid gateway name to continue`;
        }

        if (serverCount === 0) {
            return c('Info').t`Pick at least one dedicated server to continue`;
        }

        if (overBudget) {
            return c('Info').t`Remove some servers to stay within the servers you have available`;
        }

        if (specificCountryCount > 0) {
            return c('Info').t`Remove some servers from the countries that are over their limit`;
        }

        if (!hasSomeoneToApplyTo) {
            return c('Info').t`Select at least one user or group to continue`;
        }

        return undefined;
    })();

    const chosenPlaces = useMemo(() => {
        return Object.entries(mergeQuantities(model))
            .map(([locationId, count]) => {
                const location = getLocationFromId(locationId);

                if (!location) {
                    return undefined;
                }

                const country = getLocalizedCountryByAbbr(location.Country, countryOptions) ?? location.Country;
                const place = location.TranslatedCity ? `${country} — ${location.TranslatedCity}` : country;

                return count > 1 ? `${place} (${count})` : place;
            })
            .filter((place): place is string => place !== undefined);
    }, [model.quantities, model.unassignedIpQuantities, countryOptions]);

    return {
        model,
        changeModel,
        nameRules,
        addedCount: delta.net,
        deletedDedicatedIPs,
        deletedIpsLoading,
        canReview,
        incomplete,
        reviewHint,
        chosenPlaces,
        serverCount,
        heldQuantities,
    };
};
