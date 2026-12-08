import { c } from 'ttag';

import runInQueue from '@proton/shared/lib/helpers/runInQueue';

/** Set on the upload item of a file the browser handed over but cannot read. */
export class FileUnreadableError extends Error {
    constructor() {
        super(
            c('Error')
                .t`Couldn't read this file from your device. It may have been moved or deleted, or the browser lost access to it. Drop it again, or upload it with the Upload button.`
        );
        this.name = 'FileUnreadableError';
    }
}

const FILE_READ_ERROR_NAMES = ['NotFoundError', 'NotReadableError', 'SecurityError'];

const MAX_CONCURRENT_READS = 10;

/**
 * Returns the given 0-byte files the browser cannot read. Some browsers hand over a dropped file
 * that is not empty on disk as a 0-byte File: a 0-length slice resolves, but reading it whole
 * fails with NotFoundError, NotReadableError or SecurityError. Reading 0-byte files whole costs nothing.
 * Other read errors are left to the upload.
 */
export const findUnreadableFiles = async (zeroByteFiles: File[]): Promise<Set<File>> => {
    const isUnreadable = await runInQueue(
        zeroByteFiles.map(
            (file) => () =>
                file.arrayBuffer().then(
                    () => false,
                    (error) => FILE_READ_ERROR_NAMES.includes(error?.name)
                )
        ),
        MAX_CONCURRENT_READS
    );
    return new Set(zeroByteFiles.filter((_, index) => isUnreadable[index]));
};
