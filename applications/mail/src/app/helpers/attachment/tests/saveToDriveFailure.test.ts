import type { SaveToDriveFailure } from '../saveToDriveFailure';
import {
    SaveToDriveError,
    getSaveToDriveFailure,
    getSaveToDriveFailureCause,
    getShouldReportSaveToDriveFailure,
} from '../saveToDriveFailure';

describe('getSaveToDriveFailure', () => {
    it('gives the failure a step threw', () => {
        const failure: SaveToDriveFailure = { kind: 'driveFailed', driveMessage: 'Quota', shouldReport: false };

        expect(getSaveToDriveFailure(new SaveToDriveError(failure))).toBe(failure);
    });

    it("gives Mail's request failing with the server's explanation for a server error", () => {
        const error = Object.assign(new Error('Server error'), {
            status: 422,
            data: { Code: 2501, Error: 'Attachment not found' },
        });

        expect(getSaveToDriveFailure(error)).toEqual({
            kind: 'mailRequestFailed',
            serverMessage: 'Attachment not found',
        });
    });

    it("gives Mail's request failing with no explanation for a server error that has none", () => {
        const error = Object.assign(new Error('Not found'), { status: 404 });

        expect(getSaveToDriveFailure(error)).toEqual({ kind: 'mailRequestFailed', serverMessage: undefined });
    });

    it("gives Mail's request failing for a lost connection", () => {
        const error = Object.assign(new Error('Offline'), { name: 'OfflineError' });

        expect(getSaveToDriveFailure(error)).toMatchObject({ kind: 'mailRequestFailed' });
    });

    it.each([new Error('Unexpected'), new TypeError('Cannot read properties of undefined'), 'thrown text'])(
        'gives unexpected for anything else: %s',
        (error) => {
            expect(getSaveToDriveFailure(error)).toEqual({ kind: 'unexpected' });
        }
    );
});

describe('getShouldReportSaveToDriveFailure', () => {
    it.each<[SaveToDriveFailure, boolean]>([
        [{ kind: 'unexpected' }, true],
        [{ kind: 'driveFailed', shouldReport: true }, true],
        [{ kind: 'driveFailed', shouldReport: false }, false],
        [{ kind: 'mailRequestFailed' }, false],
        [{ kind: 'driveFull' }, false],
        [{ kind: 'cannotDecrypt' }, false],
    ])('for %o is %s', (failure, shouldReport) => {
        expect(getShouldReportSaveToDriveFailure(failure)).toBe(shouldReport);
    });
});

describe('getSaveToDriveFailureCause', () => {
    it("gives a SaveToDriveError's cause, and any other error as it is", () => {
        const driveError = new Error('Drive');
        const otherError = new Error('Other');

        expect(getSaveToDriveFailureCause(new SaveToDriveError({ kind: 'unexpected' }, driveError))).toBe(driveError);
        expect(getSaveToDriveFailureCause(otherError)).toBe(otherError);
    });
});
