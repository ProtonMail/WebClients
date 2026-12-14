import { useState } from 'react';

import type { ProductParam } from '@proton/shared/lib/apps/product';

import { FreeTrialCardModal } from './FreeTrialCardModal';
import { FreeTrialSuccessModal } from './FreeTrialSuccessModal';
import type { ActivateFreeTrial, FreeTrialActivation } from './types';

interface Props {
    app: ProductParam;
    open: boolean;
    /** Activates the trial with the verified payment token. */
    onActivate: ActivateFreeTrial;
    onClose: () => void;
    onCreateAddress: () => void;
    onGoToInbox: () => void;
}

/** The card step and, once the trial is active, the success modal. Both close through `onClose`. */
export const FreeTrialCardFlow = ({ app, open, onActivate, onClose, onCreateAddress, onGoToInbox }: Props) => {
    const [activation, setActivation] = useState<FreeTrialActivation>();

    if (activation) {
        return (
            <FreeTrialSuccessModal
                open={open}
                onClose={onClose}
                trialEndDate={activation.trialEndDate}
                onCreateAddress={onCreateAddress}
                onGoToInbox={onGoToInbox}
            />
        );
    }

    return (
        <FreeTrialCardModal
            app={app}
            open={open}
            onClose={onClose}
            onNotNow={onClose}
            onActivate={async (payment) => {
                setActivation(await onActivate(payment));
            }}
        />
    );
};
