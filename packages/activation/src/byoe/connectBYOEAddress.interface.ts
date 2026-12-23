import type { Address } from '@proton/shared/lib/interfaces/Address';

import type { TIME_PERIOD } from '../interface';

export type ConnectBYOEAddressFailure =
    | { type: 'no-access' }
    | { type: 'already-added'; addressID: string }
    | { type: 'create-failed'; message?: string }
    | { type: 'convert-failed'; message?: string }
    | { type: 'linked-to-another-account' }
    | { type: 'wrong-account' }
    | { type: 'token-failed' }
    /** The Google account is not a gmail.com address, e.g. a Google Workspace account: only gmail.com accounts can be connected. */
    | { type: 'unsupported-account' }
    | { type: 'claimable-address'; email: string; importEmails: boolean; importPeriod?: TIME_PERIOD }
    | { type: 'unknown'; message?: string };

export type ConnectBYOEAddressResult =
    | { status: 'success'; address: Address; importEmails: boolean }
    | { status: 'failure'; reason: ConnectBYOEAddressFailure; stage?: ConnectBYOEAddressFailureStage };

export type ConnectBYOEAddressFailureResult = Extract<ConnectBYOEAddressResult, { status: 'failure' }>;

/**
 * Where a failure happened, when it is known. `finalize` means the import task already started
 * (the claim went through) and only setting up the address failed.
 */
export type ConnectBYOEAddressFailureStage = 'finalize';

export type StartImportTaskResult = ConnectBYOEAddressFailureResult | { status: 'started' };
export type FinalizeAddressResult =
    | ConnectBYOEAddressFailureResult
    | { status: 'finalized'; address: Address | undefined };
