import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Form } from '@proton/atoms/Form/Form';
import { Label } from '@proton/atoms/Label/Label';
import { Modal } from '@proton/atoms/Modal/Modal';
import { ModalContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader } from '@proton/atoms/Modal/ModalHeader';
import type { ModalStateProps } from '@proton/atoms/Modal/useModalState';
import { CountryFlagAndName } from '@proton/components/components/country/CountryFlagAndName';
import { IcExclamationTriangleFilled } from '@proton/icons/icons/IcExclamationTriangleFilled';
import type { CountryOptions } from '@proton/payments/core/countries';

import { getLocationDisplayName, getLocationFromId } from '../../functions/gatewayHelpers';
import type { GatewayLocation } from '../../types/Gateway';

interface Props extends ModalStateProps {
    totalQuantities: Record<string, number>;
    countryOptions: CountryOptions;
    onSubmitDone: () => void;
}

export const AddServerConfirmationModal = ({ totalQuantities, countryOptions, onSubmitDone, ...rest }: Props) => {
    const handleSubmit = async () => {
        onSubmitDone();
        rest.onClose?.();
    };

    const locations: [locationName: GatewayLocation, count: number][] = [];
    let totalServerCount = 0;

    Object.keys(totalQuantities).forEach((locationId) => {
        locations.push([getLocationFromId(locationId), totalQuantities[locationId]]);

        totalServerCount += totalQuantities[locationId];
    });

    return (
        <Modal as={Form} size="small" onSubmit={handleSubmit} {...rest}>
            <ModalHeader
                title={c('Title').ngettext(
                    msgid`Add ${totalServerCount} server?`,
                    `Add ${totalServerCount} servers?`,
                    totalServerCount
                )}
            />
            <ModalContent>
                <>
                    {locations.map((location) => {
                        const number = location[1];

                        return (
                            <div className="flex *:min-size-auto md:flex-nowrap items-center mb-4">
                                <Label className="flex-1">
                                    <CountryFlagAndName
                                        countryCode={location[0].Country}
                                        countryName={getLocationDisplayName(location[0], countryOptions)}
                                    />
                                </Label>
                                <>{c('Info').ngettext(msgid`${number} server`, `${number} servers`, number)}</>
                            </div>
                        );
                    })}
                </>
                <div className="flex flex-nowrap mb-4 rounded p-2 bg-weak">
                    <IcExclamationTriangleFilled className="color-warning shrink-0" />
                    <div className="ml-2">
                        {c('Info')
                            .t`It takes 10 days to change a server's country, so make sure your selection is correct.`}
                    </div>
                </div>
            </ModalContent>
            <ModalFooter>
                <Button color="weak" onClick={rest.onClose}>
                    {c('Action').t`Cancel`}
                </Button>
                <Button color="norm" type="submit">
                    {c('Feature').t`Continue`}
                </Button>
            </ModalFooter>
        </Modal>
    );
};
