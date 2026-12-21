import { Suspense, lazy, useEffect, useRef, useState } from 'react';

import type { FreeTrialHandlers } from '../../byoe/freeTrial/types';
import type { BYOEConnectRequest } from '../../byoe/useBYOEConnectFlow';
import { useBYOEConnectSession } from '../../byoe/useBYOEConnectSession';
import { OAUTH_PROVIDER, type EASY_SWITCH_SOURCES } from '../../interface';

// The user opens at most a couple of these modals: load each one only when it is rendered
const BYOEAddressLimitModal = lazy(() =>
    import('../../byoe/BYOEAddressLimitModal').then((m) => ({
        default: m.BYOEAddressLimitModal,
    }))
);
const AddressLinkedToAnotherAccountModal = lazy(
    () => import('../Modals/AddressLinkedToAnotherAccountModal/AddressLinkedToAnotherAccountModal')
);
const BYOEConversionModal = lazy(() => import('../Modals/BYOEConversionModal/BYOEConversionModal'));
const UpsellConversionModal = lazy(() => import('../Modals/UpsellConversionModal/UpsellConversionModal'));
const RemoveForwardingModal = lazy(() => import('../Modals/RemoveForwardingModal/RemoveForwardingModal'));
const ClaimableAddressModal = lazy(() =>
    import('../Modals/ClaimableAddressModal/ClaimableAddressModal').then((m) => ({
        default: m.ClaimableAddressModal,
    }))
);
const GmailSyncModal = lazy(() => import('../Modals/GmailSyncModal/GmailSyncModal'));
const FreeTrialFlow = lazy(() =>
    import('../../byoe/freeTrial/FreeTrialFlow').then((m) => ({ default: m.FreeTrialFlow }))
);

interface Props {
    source: EASY_SWITCH_SOURCES;
    hasAccessToBYOE: boolean;
    request: BYOEConnectRequest;
    onComplete?: () => Promise<void>;
    onFinished: () => void;
}

/**
 * The modals and the connection behind a click on `ConnectGmailButton`. Mounted only once the button was clicked.
 * When the free trial is available, the trial flow owns the modal: the session's failure modals (claim, limit...)
 * open on top of it, and the connection result is handed to the flow instead of the regular post-connection modals.
 */
export const ConnectGmailFlow = ({ source, hasAccessToBYOE, request, onComplete, onFinished }: Props) => {
    // The free trial registers its connection handler when its flow mounts: the session is created before it
    const trialHandlersRef = useRef<FreeTrialHandlers>(undefined);
    // `closing` is the exit animation of the trial modal. Undefined: no trial modal.
    const [trial, setTrial] = useState<'open' | 'closing'>();

    const session = useBYOEConnectSession({
        source,
        provider: OAUTH_PROVIDER.GOOGLE,
        hasAccessToBYOE,
        request,
        onFinished,
        // Without a handler (trial modal gone, or never mounted) the session completes as for a regular connection
        freeTrial: trial
            ? {
                  onConnected: async (result) => (await trialHandlersRef.current?.onConnected(result)) ?? false,
              }
            : undefined,
    });

    const { activeModal, modalProps } = session;

    // Converting a forwarding address to a BYOE one (`conversion` request) keeps the regular modals
    const isTrialRequest = request.type === 'connect' && hasAccessToBYOE && request.offerFreeTrial;

    useEffect(() => {
        if (isTrialRequest) {
            setTrial('open');
        }
    }, [request]);

    const closeTrial = (connected: boolean) => {
        setTrial('closing');
        // The trial modal replaces the sync one: it leaves the session at once and animates out on its own
        session.dismissSyncModal();
        if (connected) {
            // Only once connected: leaving before is a cancellation. The regular post-connection modals complete
            // the flow themselves when the trial was not offered.
            void onComplete?.();
        }
    };

    const renderTrial = () => {
        if (!trial) {
            return null;
        }

        return (
            <FreeTrialFlow
                open={trial === 'open'}
                onExit={() => setTrial(undefined)}
                source={source}
                onToken={session.handleBYOEWithImportCallback}
                onConnectedRef={trialHandlersRef}
                onClose={closeTrial}
            />
        );
    };

    const renderSessionModal = () => {
        if (!activeModal || !modalProps) {
            return null;
        }

        switch (activeModal.type) {
            case 'sync':
                // The free trial replaces the regular BYOE modal with its own flow, one modal for all its steps
                if (trial) {
                    return null;
                }

                return (
                    <GmailSyncModal
                        noSkip
                        onSyncCallback={session.handleCloseForwardingModal}
                        onBYOECallback={session.handleBYOEWithImportCallback}
                        source={source}
                        hasAccessToBYOE={hasAccessToBYOE}
                        expectedEmailAddress={activeModal.expectedEmailAddress}
                        onComplete={onComplete}
                        {...modalProps}
                    />
                );
            case 'conversion':
                return (
                    <BYOEConversionModal
                        openSyncModal={session.handleOpenSyncModal}
                        openUpsellModal={session.openUpsellModal}
                        openRemoveForwardingModal={session.openRemoveForwardingModal}
                        {...modalProps}
                    />
                );
            case 'upsell':
                return <UpsellConversionModal modalProps={modalProps} />;
            case 'removeForwarding':
                return <RemoveForwardingModal {...modalProps} />;
            case 'limit':
                return (
                    <BYOEAddressLimitModal
                        limit={activeModal.limit}
                        hasAccessToBYOE={hasAccessToBYOE}
                        modalProps={modalProps}
                    />
                );
            case 'linkedToAnotherAccount':
                return <AddressLinkedToAnotherAccountModal {...modalProps} />;
            case 'claim': {
                const { email, importEmails, importPeriod } = activeModal.address;
                return (
                    <ClaimableAddressModal
                        emailAddress={email}
                        onClaim={() => session.handleClaimAddress({ account: email, importEmails, importPeriod })}
                        {...modalProps}
                    />
                );
            }
        }
    };

    return (
        <Suspense fallback={null}>
            {renderTrial()}
            {renderSessionModal()}
        </Suspense>
    );
};
