import { useRef, useState } from 'react';

import { c } from 'ttag';

import type {
    ConnectBYOEAddressFailure,
    ConnectBYOEAddressResult,
} from '@proton/activation/src/byoe/connectBYOEAddress.interface';
import type { ReconnectBYOEAddressResult } from '@proton/activation/src/byoe/reconnectBYOEAddress.interface';
import { useConnectBYOEAddress } from '@proton/activation/src/byoe/useConnectBYOEAddress';
import type { OAuthCallbackResult, OAuthRedirectState } from '@proton/activation/src/byoe/useOAuthRedirectFlow.helpers';
import { settleOAuthCallback } from '@proton/activation/src/byoe/useOAuthRedirectFlow.helpers';
import { useReconnectBYOEAddress } from '@proton/activation/src/byoe/useReconnectBYOEAddress';
import { getBYOEDisabledNotification } from '@proton/activation/src/constants';
import { getIsActiveBYOEAddress } from '@proton/activation/src/helpers/byoeAddresses';
import { useBYOEAddresses } from '@proton/activation/src/hooks/useBYOEAddresses';
import { EASY_SWITCH_SOURCES } from '@proton/activation/src/interface';
import { trackAccountImportBYOEError } from '@proton/activation/src/telemetry/accountImportFlow';
import { useNotifications } from '@proton/app-context/useNotifications';
import { replaceUrl } from '@proton/shared/lib/helpers/browser';
import type { Address } from '@proton/shared/lib/interfaces/Address';

import { getNativeSuccessUrl } from '../redirectToNative';
import { useBYOEMobileTelemetry } from '../telemetry/useBYOEMobileTelemetry';
import type { BYOEMobileConnectionError, BYOEMobileStatus } from './interface';

type ActionableOAuthCallback = Exclude<OAuthCallbackResult, { type: 'none' | 'replayed' }>;

export type ClaimableFailure = Extract<ConnectBYOEAddressFailure, { type: 'claimable-address' }>;

interface Props {
    redirectUri: string;
    /** Used by retry when the OAuth state is missing. */
    defaultImportEmails: boolean;
    setStatus: (status: BYOEMobileStatus) => void;
}

/**
 * Turns what Google sends back into a connected address, and keeps the failure to show when it does not work out.
 * Does not know about the screen: the caller decides how the status and the failure are presented.
 */
export const useBYOEMobileConnection = ({ redirectUri, defaultImportEmails, setStatus }: Props) => {
    const { createNotification } = useNotifications();
    const { trackConnectSucceeded, trackConnectFailed } = useBYOEMobileTelemetry();
    const { connectBYOEAddressWithCode, claimBYOEAddress } = useConnectBYOEAddress({
        source: EASY_SWITCH_SOURCES.ACCOUNT_LITE_BYOE,
    });

    const { getExistingToken, reconnectWithToken, reconnectWithCode } = useReconnectBYOEAddress({
        source: EASY_SWITCH_SOURCES.ACCOUNT_LITE_BYOE,
    });
    const { addresses } = useBYOEAddresses();

    // State stored before leaving for Google, kept for the retry and the claim, which happen after the round trip
    const oauthStateRef = useRef<OAuthRedirectState | undefined>(undefined);

    const [connectingEmail, setConnectingEmail] = useState<string | undefined>();
    const [error, setError] = useState<BYOEMobileConnectionError | null>(null);

    /** Returns true when the user is being handed back to the native app. */
    const handleResult = (result: ConnectBYOEAddressResult): boolean => {
        if (result.status === 'failure') {
            const { reason } = result;
            if (reason.type === 'already-added') {
                const address = addresses.find(({ ID }) => ID === reason.addressID);
                if (address && !getIsActiveBYOEAddress(address)) {
                    setError({ type: 'previously-connected', addressID: address.ID });
                    return false;
                }
            }

            setError(reason);
            if (reason.type !== 'claimable-address') {
                trackConnectFailed(reason.type === 'unsupported-account' ? 'token-failed' : reason.type);
            }
            return false;
        }

        trackConnectSucceeded();

        // Only an automatic connection hands the user back: from the settings they may want to manage their addresses.
        // The stored redirect comes back from session storage, so it is validated again
        const state = oauthStateRef.current;
        const nativeUrl = state?.autoConnect ? getNativeSuccessUrl(state.redirect, result.address.Email) : undefined;
        if (nativeUrl) {
            replaceUrl(nativeUrl);
            return true;
        }

        const notificationText = result.importEmails
            ? c('Info').t`Your address was connected. We're importing your emails.`
            : c('Info').t`Your address was connected`;

        createNotification({ text: notificationText });
        return false;
    };

    /** Runs a connection step behind the loader, whatever way it ends. */
    const runConnection = async (run: () => Promise<ConnectBYOEAddressResult>, email?: string) => {
        setConnectingEmail(email);
        setStatus('connecting');
        setError(null);
        // The status is reset in `finally` so a failure or a thrown error never leaves the screen stuck on the loader.
        // The exception is a redirect to the native app: the in-app browser takes a moment to close, and resetting
        // the status would flash the idle screen and let the user start the flow a second time.
        let isRedirectingToNative = false;
        try {
            isRedirectingToNative = handleResult(await run());
        } catch {
            // Anything thrown outside the hook's own failure results must not leave the user without feedback
            setError({ type: 'unknown' });
            trackConnectFailed('unknown');
        } finally {
            if (!isRedirectingToNative) {
                setStatus('idle');
            }
        }
    };

    /**
     * Tells the user how a reconnection went. A failed sync already told the user why (wrong Gmail account,
     * API error), so only the other cases speak here.
     */
    const notifyReconnectResult = (result: ReconnectBYOEAddressResult) => {
        if (result.status === 'success') {
            createNotification({ text: c('Notification').t`Address reconnected.` });
        } else if (result.reason.type === 'no-access') {
            createNotification(getBYOEDisabledNotification());
        } else if (result.reason.type === 'unknown' && result.reason.message) {
            createNotification({ type: 'error', text: result.reason.message });
        }
    };

    /**
     * Runs a reconnection behind `status`. Unlike a new connection, the user stays on the page afterwards,
     * and a failure is a notification: retrying would start the flow of a new address.
     */
    const runReconnection = async (
        run: () => Promise<ReconnectBYOEAddressResult>,
        status: Extract<BYOEMobileStatus, 'connecting' | 'reconnecting'>,
        email: string
    ) => {
        setConnectingEmail(email);
        setStatus(status);
        setError(null);
        try {
            notifyReconnectResult(await run());
        } catch {
            createNotification({ type: 'error', text: c('Error').t`We couldn't reconnect this address.` });
        } finally {
            setStatus('idle');
        }
    };

    /**
     * Reconnects a disconnected address with the permission the user already granted.
     * Resolves to `permission-required` when there is none: the caller must then send the user to Google.
     */
    const reconnectAddress = async (address: Address): Promise<'reconnected' | 'permission-required'> => {
        // Locks the screen while the token is looked up, so no other action can start in the meantime
        setConnectingEmail(address.Email);
        setStatus('reconnecting');

        const token = await getExistingToken(address).catch(() => undefined);
        if (!token) {
            return 'permission-required';
        }

        await runReconnection(() => reconnectWithToken(address, token), 'reconnecting', address.Email);
        return 'reconnected';
    };

    /**
     * Finishes a connection whose page was loaded again after Google's code was read. The code is single use, so the
     * connection cannot run again: the address the user did not have before leaving tells whether it went through.
     * Otherwise the user can try again from this screen, without going back to the app.
     */
    const resumeConnection = async (state: OAuthRedirectState) => {
        // A reconnection keeps the user on the page, where the address shows whether it is connected
        if (state.reconnectAddressID) {
            setStatus('idle');
            return;
        }

        const { knownAddressIDs } = state;
        const connectedAddress = knownAddressIDs
            ? addresses.find((address) => !knownAddressIDs.includes(address.ID))
            : undefined;

        await runConnection(async (): Promise<ConnectBYOEAddressResult> => {
            if (connectedAddress) {
                return { status: 'success', address: connectedAddress, importEmails: state.importEmails };
            }
            return { status: 'failure', reason: { type: 'unknown' } };
        }, connectedAddress?.Email);
    };

    /** Finishes the OAuth round trip: Google redirected back with either a code or an error. */
    const finishOAuthCallback = async (callback: ActionableOAuthCallback) => {
        oauthStateRef.current = callback.state;

        if (callback.type === 'resumed') {
            await resumeConnection(callback.state);
            return;
        }

        // Google was asked to reconnect a known address: the flow is not a new connection
        const reconnectAddressID = callback.state?.reconnectAddressID;
        const addressToReconnect = reconnectAddressID
            ? addresses.find((address) => address.ID === reconnectAddressID)
            : undefined;
        if (addressToReconnect) {
            if (callback.type === 'error') {
                createNotification({ type: 'error', text: c('Error').t`Permissions request failed.` });
                return;
            }

            await runReconnection(
                () => reconnectWithCode(addressToReconnect, { code: callback.code, redirectUri }),
                'connecting',
                addressToReconnect.Email
            );
            return;
        }

        if (callback.type === 'error') {
            trackAccountImportBYOEError({ errorStep: 'authentication' });
            setError({ type: 'token-failed' });
            trackConnectFailed('token-failed');
            return;
        }

        await runConnection(() =>
            connectBYOEAddressWithCode({
                code: callback.code,
                redirectUri,
                importEmails: callback.state.importEmails,
                onAccountResolved: setConnectingEmail,
            })
        );
    };

    const handleOAuthCallback = async (callback: ActionableOAuthCallback) => {
        try {
            await finishOAuthCallback(callback);
        } finally {
            // Whatever way the attempt ended, a later reload keeps the session but must not resume it
            settleOAuthCallback();
        }
    };

    /** Connects an address used on another account, once the user confirmed it. */
    const claimAddress = async ({ email, importEmails, importPeriod }: ClaimableFailure) => {
        await runConnection(() => claimBYOEAddress({ email, importEmails, importPeriod }), email);
    };

    return {
        connectingEmail,
        error,
        dismissError: () => setError(null),
        /** The "import emails" choice of the last attempt, to repeat it on retry. */
        getLastImportEmails: () => oauthStateRef.current?.importEmails ?? defaultImportEmails,
        handleOAuthCallback,
        claimAddress,
        reconnectAddress,
    };
};
