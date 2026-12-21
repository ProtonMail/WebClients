import { useState } from 'react';

import type { ModalProps } from '@proton/components/components/modalTwo/Modal';

import { FreeTrialModalLayout } from './FreeTrialModalLayout';
import { FreeTrialNoCardNote } from './FreeTrialNoCardNote';
import { FreeTrialNoCardStep } from './FreeTrialNoCardStep';

interface Props extends Omit<ModalProps, 'onSubmit'> {
    /** Starts the trial without a card. Rejects when the activation fails. */
    onActivate: () => Promise<void>;
    onNotNow: () => void;
}

/** Cardless variant of the free trial as its own modal: no card is asked, the account goes back to Free when the trial ends. */
export const FreeTrialNoCardModal = ({ onActivate, onNotNow, ...rest }: Props) => {
    const [activating, setActivating] = useState(false);

    return (
        <FreeTrialModalLayout
            {...rest}
            // The modal cannot be closed while the trial is activating, or the user would miss the result
            onClose={activating ? undefined : rest.onClose}
            closeDisabled={activating}
            disableCloseOnEscape={activating}
            data-testid="EasySwitch:FreeTrialNoCardModal"
            left={<FreeTrialNoCardStep onActivate={onActivate} onNotNow={onNotNow} onBusyChange={setActivating} />}
            right={<FreeTrialNoCardNote />}
        />
    );
};
