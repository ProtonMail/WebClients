import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import type { ProtonDriveClient } from '@proton/drive/sdk';
import runInQueue from '@proton/shared/lib/helpers/runInQueue';
import isTruthy from '@proton/utils/isTruthy';

import type { PickedDriveFileResult } from './downloadPickedDriveFile';
import { downloadPickedDriveFile } from './downloadPickedDriveFile';
import { createAttachmentByteBudget, isPickedBatchTooBig } from './pickedDriveFilesSize';

/*
 * This file imports Drive SDK code, so Mail must only load it with a dynamic import, never statically,
 * to keep it out of Mail's main bundle.
 */

/**
 * `tooBig`: the listed sizes don't fit, nothing was downloaded. `cancelled`: the picker's signal aborted.
 * `done`: every file was tried; each one's own status says whether it was fetched.
 */
export type FetchPickedDriveFilesResult =
    | { status: 'tooBig' }
    | { status: 'cancelled' }
    | { status: 'done'; files: PickedDriveFileResult[] };

const MAX_CONCURRENT_DOWNLOADS = 3;

interface FetchPickedDriveFilesOptions {
    /** Bytes already in the email: its attachments plus those still uploading, as the composer's size check counts them. */
    usedBytes: number;
    /** The picker's signal, aborted when the person closes it. */
    signal: AbortSignal;
}

/**
 * Downloads files picked in Drive's file picker into `File`s ready to attach, three at a time. The whole batch is
 * refused before anything is downloaded when the listed sizes don't fit; then the downloaded bytes are capped at the
 * room left in the email, across the whole batch.
 * `PickedFile.hasSignatureIssues` (the file's details failed their check) is not acted on here: the caller warns.
 */
export const fetchPickedDriveFiles = async (
    drive: ProtonDriveClient,
    pickedFiles: PickedFile[],
    { usedBytes, signal }: FetchPickedDriveFilesOptions
): Promise<FetchPickedDriveFilesResult> => {
    if (isPickedBatchTooBig(pickedFiles, usedBytes)) {
        return { status: 'tooBig' };
    }

    const budget = createAttachmentByteBudget(usedBytes);
    // Each task resolves, never rejects: a rejection would stop its lane of the queue and leave the others running.
    const files = await runInQueue(
        pickedFiles.map((picked) => {
            return async () => {
                if (signal.aborted) {
                    return undefined;
                }
                return downloadPickedDriveFile(drive, picked, budget, signal);
            };
        }),
        MAX_CONCURRENT_DOWNLOADS
    );
    // Once cancelled, whatever each file reported is dropped.
    if (signal.aborted) {
        return { status: 'cancelled' };
    }
    return { status: 'done', files: files.filter(isTruthy) };
};
