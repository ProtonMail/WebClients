import { useAddresses } from '@proton/account/addresses/hooks';
import { useApi } from '@proton/app-context/useApi';
import useBYOEFeatureStatus from '@proton/byoe/src/hooks/useBYOEFeatureStatus';
import { useDispatch } from '@proton/redux-shared-store/sharedProvider';
import { getApiError, getApiErrorMessage } from '@proton/shared/lib/api/helpers/apiErrorHelper';
import { API_CUSTOM_ERROR_CODES, HTTP_ERROR_CODES } from '@proton/shared/lib/errors';
import { findUserAddress, getIsBYOEAddress } from '@proton/shared/lib/helpers/address';
import { getEmailParts } from '@proton/shared/lib/helpers/email';
import { traceError } from '@proton/shared/lib/helpers/sentry';
import type { Address } from '@proton/shared/lib/interfaces/Address';
import { useFlag } from '@proton/unleash/useFlag';

import { checkExternalAddressClaimable, startEasySwitchSignupImportTask } from '../api/api';
import { BYOE_QUOTA_THRESHOLD_RATIO } from '../constants';
import { getStartTimeFromTimePeriod } from '../helpers/getStartTimeFromTimePeriod';
import {
    BYOE_ADDRESS_ERROR,
    type BYOE_PROVIDER,
    EASY_SWITCH_FEATURES,
    type EASY_SWITCH_SOURCES,
    type ImportToken,
    OAUTH_PROVIDER,
    type TIME_PERIOD,
} from '../interface';
import { loadImporters } from '../logic/importers/importers.actions';
import { useEasySwitchDispatch } from '../logic/store';
import { WRONG_ACCOUNT_ERROR, createTokenItem, loadSyncList } from '../logic/sync/sync.actions';
import {
    getBYOETelemetryProvider,
    trackAccountImportBYOEAuthenticated,
    trackAccountImportBYOEError,
    trackAccountImportBYOEFinished,
} from '../telemetry/accountImportFlow';
import { convertBYOEAddress, createBYOEAddress } from '../thunks/byoeAddresses';
import { updateBYOEAddressConnection } from '../thunks/updateBYOEAddressConnection';
import type {
    ConnectBYOEAddressFailure,
    ConnectBYOEAddressFailureResult,
    ConnectBYOEAddressResult,
    FinalizeAddressResult,
    StartImportTaskResult,
} from './connectBYOEAddress.interface';

/** Returns a failure result with the given reason. */
const fail = (reason: ConnectBYOEAddressFailure): ConnectBYOEAddressFailureResult => {
    return { status: 'failure', reason };
};

/**
 * Message to show for an error. Errors that don't come from the API (for example a local key generation
 * failure) have no API message: they fall back to their own message and are sent to Sentry.
 */
const getErrorMessage = (error: unknown): string | undefined => {
    const apiMessage = getApiErrorMessage(error);
    if (apiMessage) {
        return apiMessage;
    }
    traceError(error);
    return error instanceof Error ? error.message : undefined;
};

export const useConnectBYOEAddress = ({
    source,
    provider = OAUTH_PROVIDER.GOOGLE,
}: {
    source: EASY_SWITCH_SOURCES;
    provider?: BYOE_PROVIDER;
}) => {
    const api = useApi();
    const telemetryProvider = getBYOETelemetryProvider(provider);
    const [addresses] = useAddresses();
    const [hasAccessToBYOE] = useBYOEFeatureStatus();

    const dispatch = useDispatch();
    const easySwitchDispatch = useEasySwitchDispatch();

    const isClaimExternalAddressDisabled = useFlag('CanClaimExternalAddressDisabled');

    /** Whether an address that already exists on another account can be claimed by this user. */
    const canAddressBeClaimed = async (account: string): Promise<boolean> => {
        if (isClaimExternalAddressDisabled) {
            return false;
        }

        try {
            const response = await api<{ CanBeClaimed: boolean }>(checkExternalAddressClaimable(account));
            return response?.CanBeClaimed === true;
        } catch {
            return false;
        }
    };

    /** Starts the import task, mapping the "address belongs to another account" error to a failure. */
    const startImportTask = async ({
        account,
        importEmails,
        importPeriod,
        claimAddress,
    }: {
        account: string;
        importEmails: boolean;
        importPeriod?: TIME_PERIOD;
        /** Takes over an address that is used on another account. Only after the user confirmed it. */
        claimAddress?: boolean;
    }): Promise<StartImportTaskResult> => {
        try {
            await api({
                ...startEasySwitchSignupImportTask({
                    Provider: provider,
                    Source: source,
                    Account: account,
                    AutomaticImport: importEmails,
                    QuotaThresholdRatio: BYOE_QUOTA_THRESHOLD_RATIO,
                    Byoe: true,
                    StartTime: importEmails && importPeriod ? getStartTimeFromTimePeriod(importPeriod) : undefined,
                    ...(claimAddress ? { ClaimAddress: true } : {}),
                }),
                silence: [BYOE_ADDRESS_ERROR.ADDRESS_ALREADY_EXISTS],
            });
            return { status: 'started' };
        } catch (error) {
            const { code } = getApiError(error);
            if (code === BYOE_ADDRESS_ERROR.ADDRESS_ALREADY_EXISTS) {
                const canBeClaimed = await canAddressBeClaimed(account);
                if (canBeClaimed) {
                    return fail({ type: 'claimable-address', email: account, importEmails, importPeriod });
                } else {
                    return fail({ type: 'linked-to-another-account' });
                }
            }

            return fail({ type: 'unknown', message: getErrorMessage(error) });
        }
    };

    /** Converts the existing address to BYOE, or creates it when the account has none. */
    const finalizeAddress = async (
        existingAddress: Address | undefined,
        account: string
    ): Promise<FinalizeAddressResult> => {
        if (existingAddress) {
            try {
                const address = await dispatch(convertBYOEAddress({ addressID: existingAddress.ID }));
                await dispatch(updateBYOEAddressConnection({ address: existingAddress, type: 'reconnect' }));
                return { status: 'finalized', address };
            } catch (error) {
                const message = getErrorMessage(error);
                return fail({ type: 'convert-failed', message });
            }
        }

        const [local, domain] = getEmailParts(account);
        try {
            const address = await dispatch(createBYOEAddress({ emailAddressParts: { Local: local, Domain: domain } }));
            return { status: 'finalized', address };
        } catch (error) {
            const message = getErrorMessage(error);
            return fail({ type: 'create-failed', message });
        }
    };

    /** A claimable address is not an error: the user goes on to claim it. */
    const trackImportTaskFailure = (reason: ConnectBYOEAddressFailure) => {
        if (reason.type === 'linked-to-another-account') {
            trackAccountImportBYOEError({
                errorStep: 'address_linked_to_another_account',
                provider: telemetryProvider,
            });
        } else if (reason.type !== 'claimable-address') {
            trackAccountImportBYOEError({ errorStep: 'address_creation', provider: telemetryProvider });
        }
    };

    /** Last step shared by connecting and claiming: sets up the address, then refreshes the Easy Switch data. */
    const completeConnection = async ({
        existingAddress,
        account,
        importEmails,
        importPeriod,
        isClaimedAddress,
        isUpsellShown,
    }: {
        existingAddress: Address | undefined;
        account: string;
        importEmails: boolean;
        importPeriod?: TIME_PERIOD;
        isClaimedAddress: boolean;
        isUpsellShown: boolean;
    }): Promise<ConnectBYOEAddressResult> => {
        const finalized = await finalizeAddress(existingAddress, account);
        if (finalized.status === 'failure') {
            trackAccountImportBYOEError({ errorStep: 'address_creation', provider: telemetryProvider });
            return { ...finalized, stage: 'finalize' };
        }
        // Convert or create returned no address
        if (!finalized.address) {
            trackAccountImportBYOEError({ errorStep: 'address_creation', provider: telemetryProvider });
            return { ...fail({ type: 'unknown' }), stage: 'finalize' };
        }

        void easySwitchDispatch(loadSyncList());
        void easySwitchDispatch(loadImporters());

        trackAccountImportBYOEFinished({
            provider: telemetryProvider,
            hasImportEmails: importEmails,
            importPeriod,
            isUpsellShown,
            isClaimedAddress,
        });

        return { status: 'success', address: finalized.address, importEmails };
    };

    const connectBYOEAddress = async ({
        token,
        importEmails,
        importPeriod,
        isUpsellShown = false,
    }: {
        token: ImportToken;
        importEmails: boolean;
        importPeriod?: TIME_PERIOD;
        /** For telemetry: whether the caller shows an upsell after the connection. The mobile flow has none. */
        isUpsellShown?: boolean;
    }): Promise<ConnectBYOEAddressResult> => {
        if (!hasAccessToBYOE) {
            return fail({ type: 'no-access' });
        }

        // Stop if the address is already a BYOE address
        const existingAddress = findUserAddress(token.Account, addresses);
        if (existingAddress && getIsBYOEAddress(existingAddress)) {
            trackAccountImportBYOEError({ errorStep: 'address_already_connected', provider: telemetryProvider });
            return fail({ type: 'already-added', addressID: existingAddress.ID });
        }

        // The backend also tells us here if the address belongs to another account
        const importTask = await startImportTask({ account: token.Account, importEmails, importPeriod });
        if (importTask.status === 'failure') {
            trackImportTaskFailure(importTask.reason);
            return importTask;
        }

        // Intended order, as in the old hook: a failure here leaves the import task already started
        return completeConnection({
            existingAddress,
            account: token.Account,
            importEmails,
            importPeriod,
            isClaimedAddress: false,
            isUpsellShown,
        });
    };

    /**
     * Connects an address that is used on another account, once the user confirmed the claim.
     * Takes the data of the `claimable-address` failure, so the UI only has to hand it back.
     */
    const claimBYOEAddress = async ({
        email,
        importEmails,
        importPeriod,
        isUpsellShown = false,
    }: {
        email: string;
        importEmails: boolean;
        importPeriod?: TIME_PERIOD;
        /** For telemetry: whether the caller shows an upsell after the connection. The mobile flow has none. */
        isUpsellShown?: boolean;
    }): Promise<ConnectBYOEAddressResult> => {
        if (!hasAccessToBYOE) {
            return fail({ type: 'no-access' });
        }

        if (isClaimExternalAddressDisabled) {
            return fail({ type: 'linked-to-another-account' });
        }

        const importTask = await startImportTask({
            account: email,
            importEmails,
            importPeriod,
            claimAddress: true,
        });
        if (importTask.status === 'failure') {
            trackImportTaskFailure(importTask.reason);
            return importTask;
        }

        // The claim succeeded, so finalizing is the only step left
        return completeConnection({
            existingAddress: findUserAddress(email, addresses),
            account: email,
            importEmails,
            importPeriod,
            isClaimedAddress: true,
            isUpsellShown,
        });
    };

    const connectBYOEAddressWithCode = async ({
        code,
        redirectUri,
        importEmails,
        importPeriod,
        expectedEmailAddress,
        onAccountResolved,
    }: {
        code: string;
        redirectUri: string;
        importEmails: boolean;
        importPeriod?: TIME_PERIOD;
        expectedEmailAddress?: string;
        /** Called with the connected email as soon as the code is exchanged, before the address is set up. */
        onAccountResolved?: (account: string) => void;
    }): Promise<ConnectBYOEAddressResult> => {
        const response = await easySwitchDispatch(
            createTokenItem({
                Code: code,
                Provider: provider,
                RedirectUri: redirectUri,
                Source: source,
                Features: [EASY_SWITCH_FEATURES.BYOE],
                expectedEmailAddress,
                // The failure is returned to the caller, which decides what to show
                silent: true,
            })
        );

        if (response.meta.requestStatus === 'rejected') {
            const isWrongAccount = response.payload?.Error === WRONG_ACCOUNT_ERROR;
            trackAccountImportBYOEError({
                errorStep: isWrongAccount ? 'wrong_account' : 'authentication',
                provider: telemetryProvider,
            });
            // In Slim-API, only ValidationFeatureService's domain check returns 422/NOT_ALLOWED for Google BYOE
            // token creation. Other providers use that pair for different checks, and the message is localized.
            if (
                provider === OAUTH_PROVIDER.GOOGLE &&
                response.payload?.httpStatus === HTTP_ERROR_CODES.UNPROCESSABLE_ENTITY &&
                response.payload.Code === API_CUSTOM_ERROR_CODES.NOT_ALLOWED
            ) {
                return fail({ type: 'unsupported-account' });
            }
            return fail({ type: isWrongAccount ? 'wrong-account' : 'token-failed' });
        }

        trackAccountImportBYOEAuthenticated({ provider: telemetryProvider });

        onAccountResolved?.(response.payload.Account);

        return connectBYOEAddress({ token: response.payload, importEmails, importPeriod });
    };

    return {
        connectBYOEAddress,
        connectBYOEAddressWithCode,
        claimBYOEAddress,
    };
};
