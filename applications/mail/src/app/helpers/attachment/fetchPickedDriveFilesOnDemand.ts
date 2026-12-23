import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import type { ProtonDriveClient } from '@proton/drive/sdk';

import type { FetchPickedDriveFilesResult } from './fetchPickedDriveFiles';
import { reportSendFromDriveFailure } from './sendFromDriveFailure';

interface FetchPickedDriveFilesOnDemandOptions {
    /** Bytes already in the email, read once Drive's code has loaded. */
    getUsedBytes: () => number;
    /** The picker's signal, aborted when the person closes it. */
    signal: AbortSignal;
}

/**
 * Loads Drive's code, which stays out of Mail's main bundle until someone adds files from Drive, then fetches the
 * picked files. `cancelled` whenever the picker was closed, whatever happened before. An unexpected error (the
 * code failing to load, the fetch throwing) is reported and rethrown, so the picker shows its own error.
 */
export const fetchPickedDriveFilesOnDemand = async (
    drive: ProtonDriveClient,
    pickedFiles: PickedFile[],
    { getUsedBytes, signal }: FetchPickedDriveFilesOnDemandOptions
): Promise<FetchPickedDriveFilesResult> => {
    let result: FetchPickedDriveFilesResult;
    try {
        const { fetchPickedDriveFiles } = await import(
            /* webpackChunkName: "mail-send-from-drive" */ './fetchPickedDriveFiles'
        );
        if (signal.aborted) {
            return { status: 'cancelled' };
        }
        result = await fetchPickedDriveFiles(drive, pickedFiles, { usedBytes: getUsedBytes(), signal });
    } catch (error) {
        if (signal.aborted) {
            return { status: 'cancelled' };
        }
        reportSendFromDriveFailure('attachFailed', error);
        throw error;
    }
    // The batch can be refused as too big before the fetch looks at the signal
    if (signal.aborted) {
        return { status: 'cancelled' };
    }
    return result;
};
