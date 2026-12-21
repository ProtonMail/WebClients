import { useEffect, useRef, useState } from 'react';

import { useConfig } from '@proton/app-context/useConfig';
import useAppLink from '@proton/components/components/link/useAppLink';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import type { ModalProps } from '@proton/components/components/modalTwo/Modal';
import useEventManager from '@proton/components/hooks/useEventManager';
import { APPS } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

import { useBYOEGoogleSignIn } from '../../components/Modals/GmailSyncModal/useBYOEGoogleSignIn';
import type { EASY_SWITCH_SOURCES, ImportToken } from '../../interface';
import type { ReportsMap } from '../../logic/reports/reports.interface';
import { useEasySwitchSelector } from '../../logic/store';
import { selectCreateSyncState } from '../../logic/sync/sync.selectors';
import type { ConnectBYOEAddressResult } from '../connectBYOEAddress.interface';
import FreeTrialBYOEAside from './FreeTrialBYOEAside';
import { FreeTrialBenefitsNote } from './FreeTrialBenefitsNote';
import { FreeTrialCardStep } from './FreeTrialCardStep';
import { FreeTrialImportStep } from './FreeTrialImportStep';
import { FreeTrialModalLayout } from './FreeTrialModalLayout';
import { FreeTrialNoCardStep } from './FreeTrialNoCardStep';
import { FreeTrialSuccessModal } from './FreeTrialSuccessModal';
import type { ActivateFreeTrial, FreeTrialHandlers } from './types';
import { useActivateFreeTrial } from './useActivateFreeTrial';
import { useBYOEFreeTrial } from './useBYOEFreeTrial';
import { useFreeTrialPlan } from './useFreeTrialPlan';

/** The steps of the free trial, in order. */
type FreeTrialFlowPhase = 'import' | 'card' | 'success';

interface Props extends Pick<ModalProps, 'open' | 'onExit'> {
    source: EASY_SWITCH_SOURCES;
    /** The connection of the signed-in address, run by the connect session. */
    onToken: (params: {
        hasError: boolean;
        importEmails: boolean;
        importPeriod: undefined;
        token?: ImportToken;
    }) => Promise<void>;
    /** Where the flow registers the handler the connect session calls once the address is connected. */
    onConnectedRef: React.MutableRefObject<FreeTrialHandlers | undefined>;
    /**
     * The modal must close. `connected` tells whether the address got connected by then: the host only completes
     * its own flow (onboarding checklist...) when it did, not when the user leaves before.
     */
    onClose: (connected: boolean) => void;
}

/**
 * The free trial in one modal: the import step, then the card step in place once the address is connected and the
 * import is running, so the modal does not close, reopen or change size between them. Once the trial is active the
 * success modal of the design (smaller, single column) replaces it. The connect session's failure modals (claim,
 * limit) open on top.
 */
export const FreeTrialFlow = ({ source, onToken, onConnectedRef, onClose, ...modalProps }: Props) => {
    const { APP_NAME } = useConfig();
    const plan = useFreeTrialPlan();
    // The version is fixed when the flow opens: the user must not see the offer change under their eyes
    const { version: currentVersion } = useBYOEFreeTrial();
    const [version] = useState(currentVersion);
    const goToApp = useAppLink();
    const goToSettings = useSettingsLink();
    const activateTrial = useActivateFreeTrial(APP_NAME);
    const { call } = useEventManager();

    const [phase, setPhase] = useState<FreeTrialFlowPhase>('import');
    const [trialEndDate, setTrialEndDate] = useState<Date>();
    const [noCard, setNoCard] = useState(false);
    const [connectedAddress, setConnectedAddress] = useState<string>();

    const reportsMap = useEasySwitchSelector((state): ReportsMap => state.reports.reports);
    const connecting = useEasySwitchSelector(selectCreateSyncState) === 'pending';

    const isClosedRef = useRef(false);
    const close = () => {
        isClosedRef.current = true;
        onClose(connectedAddress !== undefined);
    };

    const mailboxSizeBytes = connectedAddress
        ? Object.values(reportsMap).find((report) => report.account === connectedAddress)?.size
        : undefined;

    const { signInWithGoogle } = useBYOEGoogleSignIn({
        source,
        // The free trial always imports everything: no import period
        onToken: ({ hasError, importEmails, token }) =>
            onToken({ hasError, importEmails, importPeriod: undefined, token }),
    });

    /** The address is connected and the import runs in the background: the card step takes over in place. */
    const handleConnected = async (result: Extract<ConnectBYOEAddressResult, { status: 'success' }>) => {
        // The user left while the address was connecting: nothing to show them
        if (isClosedRef.current) {
            return false;
        }

        // "Connect only" is not the trial: nothing is imported, so the regular connection screens take over. The
        // modal leaves at once, and the host completes its own flow because the address is connected.
        if (!result.importEmails) {
            isClosedRef.current = true;
            onClose(true);
            return false;
        }

        setConnectedAddress(result.address.Email);
        setPhase('card');
        return true;
    };

    // Registered afresh on every render, so the session always reaches the latest handler
    useEffect(() => {
        onConnectedRef.current = { onConnected: handleConnected };
    });
    useEffect(
        () => () => {
            onConnectedRef.current = undefined;
        },
        []
    );

    // The modal cannot be closed while the card is processed or the trial activated, or the user would miss the result
    const [cardBusy, setCardBusy] = useState(false);
    // The card step is unmounted before it can report it is idle again: only lock while it is on screen
    const closeLocked = phase === 'card' && cardBusy;

    const activate: ActivateFreeTrial = async (payment) => {
        const activation = await activateTrial(payment);
        // Pull the new subscription now: the event loop would only bring it in a few seconds, and the success step
        // sends the user to pages that read the plan. A failed refresh must not hide that the trial started.
        await call().catch(noop);
        setTrialEndDate(activation.trialEndDate);
        setNoCard(!payment.paymentToken);
        setPhase('success');
        return activation;
    };

    const renderLeft = () => {
        switch (phase) {
            case 'import':
                return (
                    <FreeTrialImportStep
                        onSubmit={(importEmails) => signInWithGoogle(importEmails)}
                        isLoading={connecting}
                    />
                );
            case 'card':
                if (version === 'cardless') {
                    return (
                        <FreeTrialNoCardStep
                            onActivate={async () => {
                                await activate({ currency: plan.currency });
                            }}
                            // The user declines the trial: the address stays connected and the import keeps running
                            onNotNow={close}
                            onBusyChange={setCardBusy}
                        />
                    );
                }

                return (
                    <FreeTrialCardStep
                        app={APP_NAME}
                        onActivate={activate}
                        // "Not now" keeps the trial, without a card: the backend disables the renewal
                        onNotNow={async () => {
                            await activate({ currency: plan.currency });
                        }}
                        onBusyChange={setCardBusy}
                    />
                );
        }
    };

    const renderRight = () => {
        if (phase === 'import') {
            return <FreeTrialBYOEAside />;
        }

        return <FreeTrialBenefitsNote mailboxSizeBytes={version === 'cardless' ? undefined : mailboxSizeBytes} />;
    };

    // The design shows the success as its own small, single column modal: it takes the place of the two column one
    if (phase === 'success') {
        return (
            <FreeTrialSuccessModal
                {...modalProps}
                onClose={close}
                trialEndDate={trialEndDate}
                noCard={noCard}
                onCreateAddress={() => {
                    close();
                    goToSettings('/identity-addresses', APPS.PROTONMAIL);
                }}
                onGoToInbox={() => {
                    close();
                    goToApp('/inbox', APPS.PROTONMAIL);
                }}
            />
        );
    }

    return (
        <FreeTrialModalLayout
            {...modalProps}
            onClose={closeLocked ? undefined : close}
            closeDisabled={closeLocked}
            disableCloseOnEscape={closeLocked}
            data-testid="EasySwitch:FreeTrialBYOEModal"
            left={renderLeft()}
            right={renderRight()}
        />
    );
};
