import type { PickedDriveFileResult } from './downloadPickedDriveFile';

export type NotAttachedResult = Extract<PickedDriveFileResult, { status: 'failed' | 'tooBig' }>;

/** The files to attach: fetched ones, and ones whose signature didn't verify (attached without a warning for now). */
export const getFetchedFiles = (results: PickedDriveFileResult[]) => {
    return results.flatMap((result) => {
        return result.status === 'fetched' || result.status === 'signatureInvalid' ? [result.file] : [];
    });
};

export const getNotAttachedResults = (results: PickedDriveFileResult[]) => {
    return results.filter((result): result is NotAttachedResult => {
        return result.status === 'failed' || result.status === 'tooBig';
    });
};
