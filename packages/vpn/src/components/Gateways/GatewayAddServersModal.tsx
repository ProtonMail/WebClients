import { useMemo, useState } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { Loader } from '@proton/atoms/Loader/Loader';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import { useModalStatic } from '@proton/atoms/Modal/useModal';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import useApiResult from '@proton/components/hooks/useApiResult';
import type { CountryOptions } from '@proton/payments/core/countries';

import { queryDeletedDedicatedIPs } from '../../apis/gateway';
import { getInitialModel } from '../../functions/gatewayHelpers';
import { useAddedQuantities, useUnassigningAddedQuantities } from '../../hooks/useAddedQuantities';
import { useSpecificCountryCount } from '../../hooks/useSpecificCountryCount';
import type { DeletedDedicatedIp, GatewayDto, GatewayLocation, GatewayUser } from '../../types/Gateway';
import { AddServerConfirmationModal } from './AddServerConfirmationModal';
import { GatewayCountrySelection } from './GatewayCountrySelection';

interface Props extends ModalStateProps {
    locations: readonly GatewayLocation[];
    deletedInCountries: Record<string, number>;
    ownedCount: number;
    usedCount: number;
    users: readonly GatewayUser[];
    countryOptions: CountryOptions;
    citiesAlreadyInUse: string[];
    showCancelButton?: boolean;
    onSubmitDone: (quantities: Record<string, number>) => void;
    onUpsell: () => void;
}

export const GatewayAddServersModal = ({
    locations,
    deletedInCountries,
    ownedCount,
    usedCount,
    users,
    countryOptions,
    onSubmitDone,
    onUpsell,
    citiesAlreadyInUse,
    showCancelButton = false,
    ...rest
}: Props) => {
    const { loading: deletedDedicatedIPsLoading, result } = useApiResult<
        { DedicatedIps: DeletedDedicatedIp[] },
        typeof queryDeletedDedicatedIPs
    >(queryDeletedDedicatedIPs, []);

    const deletedDedicatedIPs = result?.DedicatedIps;

    const [addServerConfirmationModal, showAddServerConfirmationModal] = useModalStatic(AddServerConfirmationModal);
    const [model, setModel] = useState(getInitialModel(locations));
    const remainingCount = useMemo(() => ownedCount - usedCount, [ownedCount, usedCount]);
    const addedCount = useAddedQuantities(model);
    const totalAddedCount = addedCount + useUnassigningAddedQuantities(model);
    const totalCountExceeded = useMemo(
        () => addedCount > remainingCount - (deletedDedicatedIPs?.length || 0),
        [addedCount, remainingCount]
    );
    const specificCountryCount = useSpecificCountryCount(model, remainingCount, deletedInCountries);
    const needUpsell = useMemo(
        () => totalCountExceeded || specificCountryCount > 0,
        [totalCountExceeded, specificCountryCount]
    );

    const changeModel = (diff: Partial<GatewayDto>) => setModel((model) => ({ ...model, ...diff }));

    const handleSubmit = async () => {
        const quantities = {
            ...model.quantities,
        };

        Object.keys(model.unassignedIpQuantities || {}).forEach((locationId) => {
            const count = model.unassignedIpQuantities?.[locationId] || 0;

            if (count > 0) {
                quantities[locationId] = (quantities[locationId] || 0) + count;
            }
        });

        showAddServerConfirmationModal({
            onSubmitDone: () => {
                onSubmitDone(quantities);
                rest.onClose?.();
            },
            totalQuantities: quantities,
            countryOptions,
        });
    };

    // Add checked locations in the model
    const handleUpdateCheckedLocations = (updatedCheckedLocations: GatewayLocation[]) => {
        setModel((prevModel) => ({
            ...prevModel,
            checkedLocations: updatedCheckedLocations,
        }));
    };

    return (
        <>
            <Modal size="large" as={Form} onSubmit={handleSubmit} {...rest}>
                {deletedDedicatedIPsLoading ? (
                    <Loader />
                ) : (
                    <>
                        <ModalHeader title={c('Title').t`Add dedicated servers`} />
                        <ModalContent>
                            <GatewayCountrySelection
                                locations={locations}
                                ownedCount={ownedCount}
                                usedCount={usedCount}
                                addedCount={addedCount}
                                deletedDedicatedIPs={deletedDedicatedIPs}
                                countryOptions={countryOptions}
                                citiesAlreadyInUse={citiesAlreadyInUse}
                                model={model}
                                onUpdateCheckedLocations={handleUpdateCheckedLocations}
                                changeModel={changeModel}
                            />
                        </ModalContent>
                        <ModalFooter>
                            {showCancelButton ? (
                                <Button color="weak" onClick={rest.onClose}>
                                    {c('Action').t`Cancel`}
                                </Button>
                            ) : (
                                <div />
                            )}
                            {!needUpsell && totalAddedCount >= 1 ? (
                                <Button color="norm" type="submit">
                                    {c('Feature').ngettext(
                                        msgid`Add (${totalAddedCount})`,
                                        `Add (${totalAddedCount})`,
                                        totalAddedCount
                                    )}
                                </Button>
                            ) : (
                                <Button color="norm" type="submit" disabled>
                                    {c('Feature').t`Add`}
                                </Button>
                            )}
                        </ModalFooter>
                    </>
                )}
            </Modal>
            {addServerConfirmationModal}
        </>
    );
};
