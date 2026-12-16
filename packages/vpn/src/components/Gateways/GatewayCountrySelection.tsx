import type { ChangeEvent } from 'react';
import { useRef } from 'react';

import { c, msgid } from 'ttag';

import { CountryFlagAndName } from '@proton/components/components/country/CountryFlagAndName';
import Checkbox from '@proton/components/components/input/Checkbox';
import Label from '@proton/components/components/label/Label';
import Info from '@proton/components/components/link/Info';
import { useNow } from '@proton/components/hooks/useNow';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';
import { useTrialInfo } from '@proton/payments-hooks/ui/hooks/useTrialInfo';
import type { CountryOptions } from '@proton/payments/core/countries';
import { SECOND } from '@proton/shared/lib/constants';
import clsx from '@proton/utils/clsx';

import { getLocationDisplayName, getLocationFromId, getLocationId } from '../../functions/gatewayHelpers';
import type { DeletedDedicatedIp, GatewayDto, GatewayLocation } from '../../types/Gateway';
import { ButtonNumberInput } from './ButtonNumberInput';

interface Props {
    locations: readonly GatewayLocation[];
    ownedCount: number;
    usedCount: number;
    addedCount: number;
    deletedDedicatedIPs?: DeletedDedicatedIp[];
    countryOptions: CountryOptions;
    citiesAlreadyInUse?: string[];
    isDrawer?: boolean;
    heldQuantities?: Record<string, number>;
    loading?: boolean;
    model: GatewayDto;
    onUpdateCheckedLocations: (checkedLocations: GatewayLocation[]) => void;
    changeModel: (diff: Partial<GatewayDto>) => void;
}

export const GatewayCountrySelection = ({
    locations,
    ownedCount,
    usedCount,
    addedCount,
    deletedDedicatedIPs,
    countryOptions,
    loading = false,
    model,
    citiesAlreadyInUse = [],
    isDrawer = false,
    heldQuantities = {},
    onUpdateCheckedLocations,
    changeModel,
}: Props) => {
    const { hasAtLeastOneB2BTrial } = useTrialInfo();
    const recentlyUsedServersRef = useRef<GatewayLocation[]>([]);
    const remainingCount = ownedCount - usedCount;
    const availableCount = Math.max(0, remainingCount - addedCount - (deletedDedicatedIPs?.length || 0));
    const unassignedAvailableCount = deletedDedicatedIPs?.length || 0;
    const totalCountExceeded = addedCount >= remainingCount - (deletedDedicatedIPs?.length || 0);
    const now = useNow(10 * SECOND);

    const recommendation = !hasAtLeastOneB2BTrial && (
        <div className="flex flex-nowrap gap-2 rounded p-3 bg-weak">
            <IcInfoCircle className="shrink-0" />
            <div>
                {c('Info').t`We recommend adding servers in different locations (one per city) to maximize redundancy.`}
            </div>
        </div>
    );

    const handleUnassigningLocationChecked = (event: ChangeEvent<HTMLInputElement>, location: GatewayLocation) => {
        const unassignedIpQuantities = {
            ...model.unassignedIpQuantities,
        };

        const locationId = getLocationId(location);

        if (!unassignedIpQuantities[locationId]) {
            unassignedIpQuantities[locationId] = 0;
        }

        unassignedIpQuantities[locationId] += event.target.checked ? 1 : -1;

        const mainLocation = getLocationFromId(
            Object.keys(unassignedIpQuantities).reduce((previous, locationId) =>
                (unassignedIpQuantities[locationId] || 0) > (unassignedIpQuantities[previous] || 0)
                    ? locationId
                    : previous
            )
        );

        if (mainLocation !== model.location) {
            changeModel({ location: mainLocation });
        }

        const locationString = JSON.stringify(location);
        if (event.target.checked) {
            // Add/store location if it's not already present
            if (!recentlyUsedServersRef.current.some((ip: GatewayLocation) => JSON.stringify(ip) === locationString)) {
                recentlyUsedServersRef.current = [...recentlyUsedServersRef.current, location];
            }
        } else {
            // Remove location if unchecked
            recentlyUsedServersRef.current = recentlyUsedServersRef.current.filter(
                (ip: GatewayLocation) => JSON.stringify(ip) !== locationString
            );
        }

        onUpdateCheckedLocations(recentlyUsedServersRef.current);

        return changeModel({ unassignedIpQuantities });
    };

    const handleQuantityChange = (newQuantity: number, locationId: string) => {
        const quantities = {
            ...model.quantities,
            [locationId]: newQuantity,
        };

        const mainLocation = getLocationFromId(
            Object.keys(quantities).reduce((previous, locationId) =>
                (quantities[locationId] || 0) > (quantities[previous] || 0) ? locationId : previous
            )
        );

        if (newQuantity === 0) {
            delete quantities[locationId];
        }

        changeModel({ quantities, location: mainLocation !== model.location ? mainLocation : model.location });
    };

    // Helper function to check if a location from recently used servers is already checked
    const isLocationChecked = (location: GatewayLocation) => {
        return model?.checkedLocations?.some((ip) => JSON.stringify(ip) === JSON.stringify(location));
    };

    return (
        <>
            {unassignedAvailableCount !== 0 && (
                <div>
                    <h4 className="text-bold mb-1" style={{ marginTop: 0 }}>
                        {c('Info').t`Select recently used servers`}{' '}
                        <Info
                            className="ml-1"
                            title={
                                <>
                                    <b>{c('Info').t`Recently used servers:`}</b>{' '}
                                    {c('Info')
                                        .t`When you remove a server from a Gateway, it enters a 10-day deactivation period. This server can be added to a new Gateway, but its country cannot be changed.`}
                                </>
                            }
                        />
                    </h4>
                    <p className="mb-5 color-weak" style={{ marginTop: 0 }}>
                        {c('Info').ngettext(
                            msgid`You have ${unassignedAvailableCount} recently used servers available. To allocate these servers to another country, you'll have to wait until deactivation is complete.`,
                            `You have ${unassignedAvailableCount} recently used servers available. To allocate these servers to another country, you'll have to wait until deactivation is complete.`,
                            unassignedAvailableCount
                        )}
                    </p>
                    {deletedDedicatedIPs?.map((deletedDedicatedIp) => {
                        const availableAgainAfterSeconds =
                            deletedDedicatedIp.AvailableAgainAfter - now.getTime() / 1000;
                        const availableAgainAfterHours = Math.ceil(availableAgainAfterSeconds / 3600);
                        const availableAgainAfterDays = Math.ceil(availableAgainAfterSeconds / 3600 / 24);
                        return (
                            <div key={deletedDedicatedIp.LogicalID}>
                                <Label>
                                    <Checkbox
                                        checked={isLocationChecked(deletedDedicatedIp.Location)}
                                        onChange={(e) =>
                                            handleUnassigningLocationChecked(e, deletedDedicatedIp.Location)
                                        }
                                    />{' '}
                                    <CountryFlagAndName
                                        countryCode={deletedDedicatedIp.Location.Country}
                                        countryName={getLocationDisplayName(
                                            deletedDedicatedIp.Location,
                                            countryOptions
                                        )}
                                    />
                                    <p
                                        className="color-weak"
                                        style={{ marginLeft: '60px', marginTop: 0, marginBottom: 0, fontSize: '0.9em' }}
                                    >
                                        {availableAgainAfterDays > 1
                                            ? c('Info').ngettext(
                                                  msgid`or assign to any country in ${availableAgainAfterDays} day`,
                                                  `or assign to any country in ${availableAgainAfterDays} days`,
                                                  availableAgainAfterDays
                                              )
                                            : c('Info').ngettext(
                                                  msgid`or assign to any country in ${availableAgainAfterHours} hour`,
                                                  `or assign to any country in ${availableAgainAfterHours} hours`,
                                                  availableAgainAfterHours
                                              )}
                                    </p>
                                </Label>
                            </div>
                        );
                    })}
                </div>
            )}
            <div className="flex flex-column flex-nowrap gap-4">
                <div>
                    {(!isDrawer || unassignedAvailableCount !== 0) && (
                        <h4 className="text-bold mb-1">{c('Title').t`Add new servers`}</h4>
                    )}
                    <p className="m-0 color-weak" style={{ color: totalCountExceeded ? 'var(--signal-danger)' : '' }}>
                        {c('Info').ngettext(
                            msgid`You have ${availableCount} new server available.`,
                            `You have ${availableCount} new servers available.`,
                            availableCount
                        )}
                    </p>
                </div>
                {!isDrawer && recommendation}
                <div className="flex flex-column flex-nowrap gap-1">
                    {locations.map((location) => {
                        const locationId = getLocationId(location);
                        const isCityAlreadySelected = citiesAlreadyInUse.some((logical) => logical === location.City);
                        const isDisabled =
                            isCityAlreadySelected ||
                            loading ||
                            (totalCountExceeded &&
                                !(locationId in heldQuantities) &&
                                model.quantities !== undefined &&
                                !(locationId in model.quantities));
                        return (
                            <div key={locationId} className="flex *:min-size-auto md:flex-nowrap items-center">
                                <ButtonNumberInput
                                    id={locationId}
                                    value={isCityAlreadySelected ? 1 : model.quantities?.[locationId]}
                                    min={0}
                                    // TODO: Change the max number to 99 when selecting more than one city is available.
                                    max={1}
                                    disabled={isDisabled}
                                    onChange={(newQuantity: number) => handleQuantityChange(newQuantity, locationId)}
                                    step={1}
                                    location={location}
                                    countryOptions={countryOptions}
                                    ownedCount={ownedCount}
                                    usedCount={usedCount}
                                />
                            </div>
                        );
                    })}
                </div>
                {isDrawer && recommendation}
                {hasAtLeastOneB2BTrial && (
                    <div className={clsx('flex flex-nowrap gap-2 rounded p-3 bg-weak', !isDrawer && 'mb-4')}>
                        <IcInfoCircle className="shrink-0" />
                        <div>{c('Info').t`Your free trial includes 1 dedicated server.`}</div>
                    </div>
                )}
            </div>
        </>
    );
};
