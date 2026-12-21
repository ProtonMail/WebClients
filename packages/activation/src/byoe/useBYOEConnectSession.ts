import { useEffect, useRef, useState } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { hasPaidMail } from '@proton/shared/lib/user/helpers';

import useMarkBYOEInboxCleanupDue from '../hooks/useMarkBYOEInboxCleanupDue';
import {
    type BYOE_PROVIDER,
    type EASY_SWITCH_SOURCES,
    type ImportToken,
    OAUTH_PROVIDER,
    type TIME_PERIOD,
} from '../interface';
import { setBYOEFlowResult } from '../logic/byoeFlow/byoeFlow.slice';
import { useEasySwitchDispatch } from '../logic/store';
import { changeCreateLoadingState } from '../logic/sync/sync.actions';
import {
    getBYOETelemetryProvider,
    trackAccountImportBYOEAuthenticated,
    trackAccountImportBYOEError,
} from '../telemetry/accountImportFlow';
import type { ConnectBYOEAddressFailure, ConnectBYOEAddressResult } from './connectBYOEAddress.interface';
import { getInitialModal, useActiveModal } from './useActiveModal';
import type { BYOEConnectRequest } from './useBYOEConnectFlow';
import { useConnectBYOEAddress } from './useConnectBYOEAddress';

interface Props {
    source: EASY_SWITCH_SOURCES;
    provider?: BYOE_PROVIDER;
    hasAccessToBYOE: boolean;
    /** What the user asked for: decides the modal the session opens first. Each new object opens a modal again. */
    request: BYOEConnectRequest;
    /** Called once every modal is gone and nothing is still running: the session can be unmounted. */
    onFinished: () => void;
    /**
     * Free trial mode, set while the trial modal is on screen (the session is not finished before it is gone).
     * Once the address is connected the caller is asked first. When it takes over (`true`), the trial goes on in
     * its own modal and the regular post-connection modals do not open. Failures are handled as usual.
     */
    freeTrial?: {
        onConnected: (result: Extract<ConnectBYOEAddressResult, { status: 'success' }>) => Promise<boolean>;
    };
}

/**
 * What happens once the user clicked a "connect an address" button: the modals that can come up (limits, conversion,
 * claim...), the connection itself and what the user is told when it fails. It renders nothing: the flow component
 * decides how to display the modals it gets here.
 *
 * It is only mounted after the click (see `useBYOEConnectFlow`), so the buttons on a page stay cheap until used.
 */
export const useBYOEConnectSession = ({
    source,
    provider = OAUTH_PROVIDER.GOOGLE,
    hasAccessToBYOE,
    request,
    onFinished,
    freeTrial,
}: Props) => {
    const { createNotification } = useNotifications();
    const easySwitchDispatch = useEasySwitchDispatch();

    const [user] = useUser();

    const { activeModal, modalProps, showModal, closeModal, dismissModal } = useActiveModal();

    // Number of connections in progress
    const [pendingCount, setPendingCount] = useState(0);
    const trackPending = async <T>(task: () => Promise<T>): Promise<T> => {
        setPendingCount((count) => count + 1);
        try {
            return await task();
        } finally {
            setPendingCount((count) => count - 1);
        }
    };

    const { connectBYOEAddress, claimBYOEAddress } = useConnectBYOEAddress({
        source,
        provider,
    });
    const markInboxCleanupDue = useMarkBYOEInboxCleanupDue();

    const onConnectionComplete = () => {
        easySwitchDispatch(changeCreateLoadingState('idle'));
        closeModal('sync');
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
                showModal({ type: 'linkedToAnotherAccount' });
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
                showModal({ type: 'claim', address: { email, importEmails, importPeriod } });
            } else {
                notifyFailure(result.reason);
            }
            onConnectionComplete();
            return;
        }

        // Not awaited: the success screen must not wait for two feature writes
        void markInboxCleanupDue({ importEmails: result.importEmails });

        if (freeTrial && (await freeTrial.onConnected(result))) {
            // The trial continues in its modal: the loading state resets, but the regular post-connection
            // modals (more storage, setup success) do not open
            easySwitchDispatch(changeCreateLoadingState('idle'));
            return;
        }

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
                trackAccountImportBYOEError({
                    errorStep: 'authentication',
                    provider: getBYOETelemetryProvider(provider),
                });
            }
            onConnectionComplete();
            return;
        }

        trackAccountImportBYOEAuthenticated({ provider: getBYOETelemetryProvider(provider) });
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
            closeModal('sync');
        }
    };

    /** Drops the sync modal at once, for the free trial flow that has its own modal and animates it out itself. */
    const dismissSyncModal = () => dismissModal('sync');

    const handleOpenSyncModal = (expectedEmailAddress: string | undefined) =>
        showModal({ type: 'sync', expectedEmailAddress });

    // Every click makes a new request, also while the session is still running a connection the user left behind
    useEffect(() => {
        showModal(getInitialModal(request));
    }, [request]);

    // A connection can outlive the modal that started it (the user closes it while waiting): keep going until done
    const isActive = activeModal !== undefined || pendingCount > 0 || freeTrial !== undefined;
    const hasStartedRef = useRef(false);
    useEffect(() => {
        if (isActive) {
            hasStartedRef.current = true;
        } else if (hasStartedRef.current) {
            onFinished();
        }
    }, [isActive]);

    return {
        activeModal,
        modalProps,
        handleOpenSyncModal,
        handleCloseForwardingModal,
        dismissSyncModal,
        handleBYOEWithImportCallback: (args: Parameters<typeof handleBYOEWithImportCallback>[0]) =>
            trackPending(() => handleBYOEWithImportCallback(args)),
        handleClaimAddress: (args: Parameters<typeof handleClaimAddress>[0]) =>
            trackPending(() => handleClaimAddress(args)),
        openUpsellModal: () => showModal({ type: 'upsell' }),
        openRemoveForwardingModal: () => showModal({ type: 'removeForwarding' }),
    };
};
