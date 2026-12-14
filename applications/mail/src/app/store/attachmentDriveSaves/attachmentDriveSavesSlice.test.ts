import type { AttachmentDriveSavesState } from './attachmentDriveSavesSlice';
import { attachmentDriveSavesActions, attachmentDriveSavesReducer } from './attachmentDriveSavesSlice';

const reducer = attachmentDriveSavesReducer.attachmentDriveSaves;

describe('attachmentDriveSavesSlice', () => {
    it('starting a save drops an earlier end state, leaving it busy with no percentage', () => {
        const next = reducer(
            { ID1: { status: 'failed' }, ID2: { status: 'saved', drivePath: '/volume/file' } },
            attachmentDriveSavesActions.start('ID1')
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
});
