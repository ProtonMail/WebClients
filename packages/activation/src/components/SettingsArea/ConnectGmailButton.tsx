import { useState } from 'react';

import { c } from 'ttag';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { Button } from '@proton/atoms/Button/Button';
import ReachedLimitForwardingModal from '@proton/byoe/src/components/ReachedLimitForwardingModal/ReachedLimitForwardingModal';
import UpsellForwardingModal from '@proton/byoe/src/components/UpsellForwardingModal/UpsellForwardingModal';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import { hasPaidMail } from '@proton/shared/lib/user/helpers';
import googleLogo from '@proton/styles/assets/img/import/providers/google.svg';

import type { ConnectBYOEAddressFailure, ConnectBYOEAddressResult } from '../../byoe/connectBYOEAddress.interface';
import { useBYOEFreeTrial } from '../../byoe/freeTrial/useBYOEFreeTrial';
import { useBYOEGating } from '../../byoe/useBYOEGating';
import { useConnectBYOEAddress } from '../../byoe/useConnectBYOEAddress';
import { getBYOEDisabledNotification } from '../../constants';
import useBYOEAddressesCounts from '../../hooks/useBYOEAddressesCounts';
import useMarkBYOEInboxCleanupDue from '../../hooks/useMarkBYOEInboxCleanupDue';
import type { EASY_SWITCH_SOURCES, ImportToken, TIME_PERIOD } from '../../interface';
import { setBYOEFlowResult } from '../../logic/byoeFlow/byoeFlow.slice';
import { useEasySwitchDispatch } from '../../logic/store';
import { changeCreateLoadingState } from '../../logic/sync/sync.actions';
import { trackAccountImportBYOEAuthenticated, trackAccountImportBYOEError } from '../../telemetry/accountImportFlow';
import AddressLinkedToAnotherAccountModal from '../Modals/AddressLinkedToAnotherAccountModal/AddressLinkedToAnotherAccountModal';
import BYOEConversionModal from '../Modals/BYOEConversionModal/BYOEConversionModal';
import { ClaimableAddressModal } from '../Modals/ClaimableAddressModal/ClaimableAddressModal';
import GmailSyncModal from '../Modals/GmailSyncModal/GmailSyncModal';
import RemoveForwardingModal from '../Modals/RemoveForwardingModal/RemoveForwardingModal';
import UpsellConversionModal from '../Modals/UpsellConversionModal/UpsellConversionModal';

interface Props {
    showIcon?: boolean;
    className?: string;
    buttonText?: string;
    onComplete?: () => Promise<void>;
    onBYOEFlowStart?: () => void;
    onClick?: () => void;
    source: EASY_SWITCH_SOURCES;
}

const ConnectGmailButton = ({
    showIcon,
    className,
    buttonText = c('Action').t`Set up auto-forwarding from Gmail`,
    onComplete,
    onBYOEFlowStart,
    onClick,
    source,
}: Props) => {
    const { createNotification } = useNotifications();
    const easySwitchDispatch = useEasySwitchDispatch();

    const [user] = useUser();
    const [addresses] = useAddresses();

    const { hasAccessToBYOE, isLoadingGating, checkGating, isInMaintenance } = useBYOEGating();
    const { isFreeTrialAvailable } = useBYOEFreeTrial();
    const { forwardingList } = useBYOEAddressesCounts();
    const disabled = isLoadingGating || isInMaintenance || !addresses;

    const [syncModalProps, setSyncModalOpen, renderSyncModal] = useModalState();
    const [reachedLimitForwardingModalProps, setReachedLimitForwardingModalOpen, renderReachedLimitForwardingModal] =
        useModalState();
    const [upsellForwardingModalProps, setUpsellForwardingModalOpen, renderUpsellForwardingModal] = useModalState();
    const [upsellConversionModalProps, setUpsellConversionModalOpen, renderUpsellConversionModal] = useModalState();
    const [conversionModalProps, setConversionModalOpen, renderConversionModal] = useModalState();
    const [removeForwardingModalProps, setRemoveForwardingModalOpen, renderRemoveForwardingModal] = useModalState();
    const [
        addressLinkedToAnotherAccountModalProps,
        setAddressLinkedToAnotherAccountModalOpen,
        renderAddressLinkedToAnotherAccountModal,
    ] = useModalState();
    const [claimableAddressModalProps, setClaimableAddressModalOpen, renderClaimableAddressModal] = useModalState();

    const [expectedEmailAddress, setExpectedEmailAddress] = useState<string | undefined>();
    const [claimableAddress, setClaimableAddress] = useState<
        | {
              email: string;
              importEmails: boolean;
              importPeriod: TIME_PERIOD | undefined;
          }
        | undefined
    >();

    const { connectBYOEAddress, claimBYOEAddress } = useConnectBYOEAddress({
        source,
    });
    const markInboxCleanupDue = useMarkBYOEInboxCleanupDue();

    const onConnectionComplete = () => {
        easySwitchDispatch(changeCreateLoadingState('idle'));
        setSyncModalOpen(false);
        setExpectedEmailAddress(undefined);
    };

    /** The hook only reports what happened: what the user sees is decided here. */
    const notifyFailure = (reason: ConnectBYOEAddressFailure) => {
        switch (reason.type) {
            case 'already-added':
                createNotification({
                    type: 'error',
                    text: c('Error').t`Address is already added to your account`,
                });
                break;
            case 'linked-to-another-account':
                setAddressLinkedToAnotherAccountModalOpen(true);
                break;
            case 'convert-failed':
            case 'create-failed':
                if (reason.message) {
                    createNotification({ type: 'error', text: reason.message });
                }
                createNotification({
                    type: 'error',
                    text:
                        reason.type === 'convert-failed'
                            ? c('Error').t`Something went wrong while converting the address`
                            : c('Error').t`Something went wrong while creating the address`,
                });
                break;
            case 'unknown':
                if (reason.message) {
                    createNotification({ type: 'error', text: reason.message });
                }
                break;
            default:
                // no-access, claimable-address (handled by the caller), token errors (already notified)
                break;
        }
    };

    const handleConnectResult = async (result: ConnectBYOEAddressResult) => {
        if (result.status === 'failure') {
            if (result.reason.type === 'claimable-address') {
                const { email, importEmails, importPeriod } = result.reason;
                setClaimableAddress({ email, importEmails, importPeriod });
                setClaimableAddressModalOpen(true);
            } else {
                notifyFailure(result.reason);
            }
            onConnectionComplete();
            return;
        }

        // Not awaited: the success screen must not wait for two feature writes
        void markInboxCleanupDue({ importEmails: result.importEmails });
        onConnectionComplete();
        easySwitchDispatch(
            setBYOEFlowResult({
                connectedAddress: result.address.Email,
                isPaid: hasPaidMail(user),
                skipImport: !result.importEmails,
            })
        );
    };

    const handleBYOEWithImportCallback = async ({
        hasError,
        importEmails,
        importPeriod,
        token,
    }: {
        hasError: boolean;
        importEmails: boolean;
        importPeriod: TIME_PERIOD | undefined;
        token?: ImportToken;
    }) => {
        // The token could not be set up (already notified) or the user has no access to BYOE: close the modal
        if (!hasAccessToBYOE || hasError || !token) {
            if (hasAccessToBYOE) {
                trackAccountImportBYOEError({ errorStep: 'authentication' });
            }
            onConnectionComplete();
            return;
        }

        trackAccountImportBYOEAuthenticated();
        const result = await connectBYOEAddress({
            token,
            importEmails,
            importPeriod,
            isUpsellShown: !hasPaidMail(user) && importEmails,
        });
        await handleConnectResult(result);
    };

    /** Returns whether the claim went through, so the claim modal knows it can close. */
    const handleClaimAddress = async ({
        account,
        importEmails,
        importPeriod,
    }: {
        account: string;
        importEmails: boolean;
        importPeriod: TIME_PERIOD | undefined;
    }): Promise<boolean> => {
        const result = await claimBYOEAddress({
            email: account,
            importEmails,
            importPeriod,
            isUpsellShown: !hasPaidMail(user) && importEmails,
        });
        // Once the claim itself succeeded, a failure while finalizing the address does not keep the modal open
        const isClaimed = result.status === 'success' || result.stage === 'finalize';
        if (result.status === 'failure' && !isClaimed) {
            notifyFailure(result.reason);
            onConnectionComplete();
            return false;
        }
        await handleConnectResult(result);
        return true;
    };

    const handleCloseForwardingModal = (hasError?: boolean) => {
        if (!hasError) {
            setSyncModalOpen(false);
        }
    };

    const handleAddForwarding = () => {
        onClick?.();

        if (!addresses) {
            return;
        }

        const outcome = checkGating();
        if (outcome === 'feature-disabled') {
            createNotification(getBYOEDisabledNotification());
        } else if (outcome === 'free-limit') {
            setUpsellForwardingModalOpen(true);
        } else if (outcome === 'paid-limit') {
            setReachedLimitForwardingModalOpen(true);
        } else {
            onBYOEFlowStart?.();
            if (forwardingList.length > 0 && hasAccessToBYOE) {
                setConversionModalOpen(true);
            } else {
                setSyncModalOpen(true);
            }
        }
    };

    const handleOpenSyncModal = async (expectedEmailAddress: string | undefined) => {
        setExpectedEmailAddress(expectedEmailAddress);
        setSyncModalOpen(true);
    };

    return (
        <>
            <Button
                className={className}
                onClick={handleAddForwarding}
                disabled={disabled}
                data-testid="ProviderButton:googleCardForward"
            >
                {/* Same size as the other provider logos, so the buttons and their placeholders match */}
                {showIcon && <img src={googleLogo} alt="" width={16} height={16} />}
                {buttonText}
            </Button>

            {renderSyncModal && (
                <GmailSyncModal
                    noSkip
                    onSyncCallback={handleCloseForwardingModal}
                    onBYOECallback={handleBYOEWithImportCallback}
                    source={source}
                    hasAccessToBYOE={hasAccessToBYOE}
                    // Converting a forwarding to a BYOE address is not part of the free trial
                    isFreeTrial={isFreeTrialAvailable && !expectedEmailAddress}
                    expectedEmailAddress={expectedEmailAddress}
                    onCloseCallback={() => setExpectedEmailAddress(undefined)}
                    onComplete={onComplete}
                    {...syncModalProps}
                />
            )}

            {renderConversionModal && (
                <BYOEConversionModal
                    openUpsellModal={() => setUpsellConversionModalOpen(true)}
                    openSyncModal={handleOpenSyncModal}
                    openRemoveForwardingModal={() => setRemoveForwardingModalOpen(true)}
                    {...conversionModalProps}
                />
            )}

            {renderReachedLimitForwardingModal && <ReachedLimitForwardingModal {...reachedLimitForwardingModalProps} />}
            {renderUpsellConversionModal && <UpsellConversionModal modalProps={upsellConversionModalProps} />}
            {renderUpsellForwardingModal && (
                <UpsellForwardingModal hasAccessToBYOE={hasAccessToBYOE} modalProps={upsellForwardingModalProps} />
            )}
            {renderRemoveForwardingModal && <RemoveForwardingModal {...removeForwardingModalProps} />}
            {renderAddressLinkedToAnotherAccountModal && (
                <AddressLinkedToAnotherAccountModal {...addressLinkedToAnotherAccountModalProps} />
            )}
            {renderClaimableAddressModal && claimableAddress && (
                <ClaimableAddressModal
                    emailAddress={claimableAddress.email}
                    onClaim={() =>
                        handleClaimAddress({
                            account: claimableAddress.email,
                            importEmails: claimableAddress.importEmails,
                            importPeriod: claimableAddress.importPeriod,
                        })
                    }
                    {...claimableAddressModalProps}
                />
            )}
        </>
    );
};

export default ConnectGmailButton;
