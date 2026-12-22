import type { AttachmentDriveSavesState } from './attachmentDriveSavesSlice';
import { attachmentDriveSavesActions, attachmentDriveSavesReducer } from './attachmentDriveSavesSlice';

const reducer = attachmentDriveSavesReducer.attachmentDriveSaves;

describe('attachmentDriveSavesSlice', () => {
    it('starting a save drops an earlier end state, leaving it busy with no percentage', () => {
        const next = reducer(
            { ID1: { status: 'failed', notificationID: 3 }, ID2: { status: 'saved', drivePath: '/volume/file' } },
            attachmentDriveSavesActions.start({ attachmentID: 'ID1' })
        );

        expect(next).toEqual({ ID1: { status: 'saving' }, ID2: { status: 'saved', drivePath: '/volume/file' } });
    });

    it.each<[string, AttachmentDriveSavesState]>([
        ['an unknown', {}],
        ['a saved', { ID1: { status: 'saved', drivePath: '/volume/file' } }],
    ])("a progress report for an attachment that isn't saving is ignored, for %s attachment", (_, state) => {
        const next = reducer(state, attachmentDriveSavesActions.progress({ attachmentID: 'ID1', percentage: 40 }));

        expect(next).toEqual(state);
    });

    it('an accepted signature warning is ignored once the save is gone', () => {
        const next = reducer({}, attachmentDriveSavesActions.signatureAccepted('ID1'));

        expect(next).toEqual({});
    });

    it('a save Save all started is marked, and stays marked through a progress report', () => {
        const started = reducer({}, attachmentDriveSavesActions.start({ attachmentID: 'ID1', isFromSaveAll: true }));
        const next = reducer(started, attachmentDriveSavesActions.progress({ attachmentID: 'ID1', percentage: 40 }));

        expect(next.ID1).toEqual({ status: 'saving', isFromSaveAll: true, percentage: 40 });
    });

    it("a save started on its own isn't marked as Save all's, even after one that was", () => {
        const next = reducer(
            { ID1: { status: 'failed' } },
            attachmentDriveSavesActions.start({ attachmentID: 'ID1', isFromSaveAll: false })
        );

        expect(next.ID1).toEqual({ status: 'saving' });
    });

    it('an accepted signature warning is kept through a progress report', () => {
        const next = reducer(
            { ID1: { status: 'saving', signatureAccepted: true } },
            attachmentDriveSavesActions.progress({ attachmentID: 'ID1', percentage: 40 })
        );

        expect(next.ID1).toHaveProperty('signatureAccepted', true);
    });
});
