import type { PickedFile } from '@proton/drive/public/drivePickerModal';

import type { PickedDriveFileResult } from '../downloadPickedDriveFile';
import { getFetchedFiles, getNotAttachedResults } from '../pickedDriveFileResults';

const pickedFile = (name: string): PickedFile => {
    return {
        uid: `uid-${name}`,
        name,
        mediaType: 'text/plain',
        size: 1,
        modificationTime: new Date(0),
        hasSignatureIssues: false,
    };
};

const fetched = { status: 'fetched', picked: pickedFile('a.txt'), file: new File(['a'], 'a.txt') } as const;
const flagged = { status: 'signatureInvalid', picked: pickedFile('b.txt'), file: new File(['b'], 'b.txt') } as const;
const failed = { status: 'failed', picked: pickedFile('c.txt'), cause: new Error('Download failed') } as const;
const tooBig = { status: 'tooBig', picked: pickedFile('d.txt') } as const;
const results: PickedDriveFileResult[] = [fetched, flagged, failed, tooBig];

describe('pickedDriveFileResults', () => {
    it('getFetchedFiles keeps the fetched and signature-flagged files, in order', () => {
        expect(getFetchedFiles(results)).toEqual([fetched.file, flagged.file]);
    });

    it('getNotAttachedResults keeps the failed and too big results, in order', () => {
        expect(getNotAttachedResults(results)).toEqual([failed, tooBig]);
    });
});
