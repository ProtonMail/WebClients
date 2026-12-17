import { useState } from 'react';

import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import type { ProductParam } from '@proton/shared/lib/apps/product';

import { FreeTrialCardNote } from './FreeTrialCardNote';
import { FreeTrialCardStep } from './FreeTrialCardStep';
import { FreeTrialModalLayout } from './FreeTrialModalLayout';
import type { FreeTrialPayment } from './types';
import { useFreeTrialPlan } from './useFreeTrialPlan';

interface Props extends Omit<ModalProps, 'onSubmit'> {
    app: ProductParam;
    /** Called with the verified payment token. Rejects when the activation fails. */
    onActivate: (payment: FreeTrialPayment) => Promise<void>;
    onNotNow: () => void;
}

/** Card step of the free trial as a modal: the user adds a card, nothing is charged today. */
export const FreeTrialCardModal = ({ app, onActivate, onNotNow, ...rest }: Props) => {
    const plan = useFreeTrialPlan();
    const [busy, setBusy] = useState(false);

    return (
        <FreeTrialModalLayout
            {...rest}
            // The modal cannot be closed while the card is processed or the trial activated, or the user would miss the result
            onClose={busy ? undefined : rest.onClose}
            closeDisabled={busy}
            disableCloseOnEscape={busy}
            data-testid="EasySwitch:FreeTrialCardModal"
            left={<FreeTrialCardStep app={app} onActivate={onActivate} onNotNow={onNotNow} onBusyChange={setBusy} />}
            right={<FreeTrialCardNote {...plan} />}
        />
    );
};
