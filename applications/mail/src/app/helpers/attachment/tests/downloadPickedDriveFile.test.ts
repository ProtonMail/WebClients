import type { PickedFile } from '@proton/drive/public/drivePickerModal';
import { AbortError, ConnectionError } from '@proton/drive/sdk';

import { getFailedDownloadResult } from '../downloadPickedDriveFile';

const picked: PickedFile = {
    uid: 'a',
    name: 'a.pdf',
    mediaType: 'application/pdf',
    size: 3,
    modificationTime: new Date('2026-03-04T05:06:07Z'),
    hasSignatureIssues: false,
};

const failedDownload = {
    picked,
    error: new ConnectionError('Network failure'),
    isOverLimit: false,
    hasContentSignatureIssues: false,
    chunks: [new Uint8Array([1, 2]), new Uint8Array([3])],
};

describe('getFailedDownloadResult', () => {
    it('reports too big when the file went over the limit, even if its signature failed too', () => {
        const result = getFailedDownloadResult({
            ...failedDownload,
            error: new AbortError(),
            isOverLimit: true,
            hasContentSignatureIssues: true,
        });

        expect(result).toEqual({ status: 'tooBig', picked });
    });

    it('returns the whole file, marked for a warning, when only its content signature failed', async () => {
        const result = getFailedDownloadResult({ ...failedDownload, hasContentSignatureIssues: true });

        if (result.status !== 'signatureInvalid') {
            throw new Error(`Expected signatureInvalid, got ${result.status}`);
        }
        expect(result.file.name).toBe('a.pdf');
        expect(Array.from(new Uint8Array(await result.file.arrayBuffer()))).toEqual([1, 2, 3]);
    });

    it("reports any other Drive failure with Drive's message", () => {
        const result = getFailedDownloadResult(failedDownload);

        expect(result).toEqual({
            status: 'failed',
            picked,
            driveMessage: 'Network failure',
            cause: failedDownload.error,
        });
    });

    it('reports a failure from outside Drive without a message', () => {
        const error = new TypeError('Unexpected');

        const result = getFailedDownloadResult({ ...failedDownload, error });

        expect(result).toEqual({ status: 'failed', picked, driveMessage: undefined, cause: error });
    });
});
