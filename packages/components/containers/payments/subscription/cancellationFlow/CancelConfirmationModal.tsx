import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import type { ModalProps } from '@proton/atoms/Modal/Modal';
import { Modal as ModalTwo } from '@proton/atoms/Modal/Modal';
import { ModalContent as ModalTwoContent } from '@proton/atoms/Modal/ModalContent';
import { ModalFooter as ModalTwoFooter } from '@proton/atoms/Modal/ModalFooter';
import { ModalHeader as ModalTwoHeader } from '@proton/atoms/Modal/ModalHeader';
import { IcCrossBig } from '@proton/icons/icons/IcCrossBig';
import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import useCancellationTelemetry from '@proton/payments-hooks/telemetry/useCancellationTelemetry';

import SettingsLink from '../../../../components/link/SettingsLink';
import StripedItem from '../../../../components/stripedList/StripedItem';
import { StripedList } from '../../../../components/stripedList/StripedList';
import type { ConfirmationModal } from './interface';

interface Props extends ModalProps, ConfirmationModal {
    ctaText: string;
    cancelSubscription: () => void;
}

const CancelConfirmationModal = ({
    ctaText,
    description,
    warningPoints,
    warningTitle,
    cancelSubscription,
    ...modalProps
}: Props) => {
    const { sendCancelModalKeepPlanReport, sendCancelModalConfirmCancelReport } = useCancellationTelemetry();

    const handleClick = () => {
        sendCancelModalConfirmCancelReport();
        cancelSubscription();
    };

    const handleKeepPlan = () => {
        sendCancelModalKeepPlanReport();
    };

    return (
        <ModalTwo {...modalProps} data-testid="cancellation-reminder-confirmation">
            <ModalTwoHeader title={c('Subscription reminder').t`Cancel subscription?`} />
            <ModalTwoContent className="mb-6">
                <div className="flex flex-nowrap flex-row">
                    <div className="shrink-0 mr-2">
                        <IcExclamationCircleFilled className="color-danger" />
                    </div>
                    <div className="flex-1">{description}</div>
                </div>
                <p className="mb-4 mt-6 text-lg text-bold">{warningTitle}</p>
                <StripedList alternate="odd" className="mt-0">
                    {warningPoints.map((text) => (
                        <StripedItem key={text} left={<IcCrossBig className="color-danger" />}>
                            {text}
                        </StripedItem>
                    ))}
                </StripedList>
            </ModalTwoContent>
            <ModalTwoFooter className="flex justify-space-between">
                <ButtonLike
                    as={SettingsLink}
                    onClick={handleKeepPlan}
                    path="/dashboard"
                    shape="outline"
                    color="weak"
                    className="flex flex-nowrap items-center justify-center"
                >
                    {ctaText}
                </ButtonLike>
                <Button color="danger" data-testid="confirm-cancellation-button" onClick={handleClick}>{c(
                    'Subscription reminder'
                ).t`Cancel subscription`}</Button>
            </ModalTwoFooter>
        </ModalTwo>
    );
};

export default CancelConfirmationModal;
