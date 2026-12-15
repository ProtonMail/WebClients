import { Suspense, lazy } from 'react';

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

interface Props {
    source: EASY_SWITCH_SOURCES;
    hasAccessToBYOE: boolean;
    request: BYOEConnectRequest;
    onComplete?: () => Promise<void>;
    onFinished: () => void;
}

/** The modals and the connection behind a click on `ConnectGmailButton`. Mounted only once the button was clicked. */
export const ConnectGmailFlow = ({ source, hasAccessToBYOE, request, onComplete, onFinished }: Props) => {
    const {
        activeModal,
        modalProps,
        isFreeTrialAvailable,
        handleOpenSyncModal,
        handleCloseForwardingModal,
        handleBYOEWithImportCallback,
        handleClaimAddress,
        openUpsellModal,
        openRemoveForwardingModal,
    } = useBYOEConnectSession({
        source,
        provider: OAUTH_PROVIDER.GOOGLE,
        hasAccessToBYOE,
        request,
        onFinished,
    });

    if (!activeModal || !modalProps) {
        return null;
    }

    const renderModal = () => {
        switch (activeModal.type) {
            case 'sync':
                return (
                    <GmailSyncModal
                        noSkip
                        onSyncCallback={handleCloseForwardingModal}
                        onBYOECallback={handleBYOEWithImportCallback}
                        source={source}
                        hasAccessToBYOE={hasAccessToBYOE}
                        // Converting a forwarding to a BYOE address is not part of the free trial
                        isFreeTrial={isFreeTrialAvailable && !activeModal.expectedEmailAddress}
                        expectedEmailAddress={activeModal.expectedEmailAddress}
                        onComplete={onComplete}
                        {...modalProps}
                    />
                );
            case 'conversion':
                return (
                    <BYOEConversionModal
                        openSyncModal={handleOpenSyncModal}
                        openUpsellModal={openUpsellModal}
                        openRemoveForwardingModal={openRemoveForwardingModal}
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
                        onClaim={() => handleClaimAddress({ account: email, importEmails, importPeriod })}
                        {...modalProps}
                    />
                );
            }
        }
    };

    return <Suspense fallback={null}>{renderModal()}</Suspense>;
};
