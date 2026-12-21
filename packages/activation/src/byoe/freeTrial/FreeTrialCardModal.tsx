import { useState } from 'react';

import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import type { ProductParam } from '@proton/shared/lib/apps/product';

import { FreeTrialCardNote } from './FreeTrialCardNote';
import { FreeTrialCardStep } from './FreeTrialCardStep';
import { FreeTrialModalLayout } from './FreeTrialModalLayout';
import type { ActivateFreeTrial, FreeTrialActivation } from './types';
import { useFreeTrialPlan } from './useFreeTrialPlan';

interface Props extends Omit<ModalProps, 'onSubmit'> {
    app: ProductParam;
    /** Starts the trial with the verified payment token. Rejects when the activation fails. */
    onActivate: (payment: Parameters<ActivateFreeTrial>[0]) => Promise<FreeTrialActivation>;
    onNotNow: () => Promise<void>;
    /** Size of the connected Gmail mailbox, shown in the storage note. */
    mailboxSizeBytes?: number;
}

/**
 * Card step of the free trial as a standalone modal, opened by the reminder entries (banner, popup, email link
 * through the URL parameter). The trial flow renders the same step content in place, in its own modal.
 */
export const FreeTrialCardModal = ({ app, onActivate, onNotNow, mailboxSizeBytes, ...rest }: Props) => {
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
            right={<FreeTrialCardNote mailboxSizeBytes={mailboxSizeBytes} {...plan} />}
        />
    );
};
