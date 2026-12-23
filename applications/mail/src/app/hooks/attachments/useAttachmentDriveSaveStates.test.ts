import { act } from '@testing-library/react';

import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { renderHook } from '../../helpers/tests/render';
import { attachmentDriveSavesActions } from '../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import { useAreAllAttachmentsSavedToDrive, useSavingAttachmentIDs } from './useAttachmentDriveSaveStates';

const attachments = [{ ID: 'ID1' }, { ID: 'ID2' }] as Attachment[];

describe('useAreAllAttachmentsSavedToDrive', () => {
    it.each([
        { savedIDs: ['ID1'], attachmentsToCheck: attachments, expected: false },
        { savedIDs: ['ID1', 'ID2'], attachmentsToCheck: attachments, expected: true },
        { savedIDs: [], attachmentsToCheck: [], expected: false },
    ])(
        'all saved only when every attachment is saved: $savedIDs saved of $attachmentsToCheck.length is $expected',
        async ({ savedIDs, attachmentsToCheck, expected }) => {
            const { result } = await renderHook({
                useCallback: () => useAreAllAttachmentsSavedToDrive(attachmentsToCheck),
                init: (store) => {
                    savedIDs.forEach((attachmentID) =>
                        store.dispatch(attachmentDriveSavesActions.saved({ attachmentID, nodeUid: 'volume~file' }))
                    );
                },
            });

            expect(result.current).toBe(expected);
        }
    );
});

describe('useSavingAttachmentIDs', () => {
    it('the saving IDs keep the same array when only a percentage changes', async () => {
        const { result, store } = await renderHook({
            useCallback: () => useSavingAttachmentIDs(attachments),
            init: (store) => {
                store.dispatch(attachmentDriveSavesActions.start({ attachmentID: 'ID1' }));
            },
        });
        const before = result.current;
        expect(before).toEqual(['ID1']);

        act(() => {
            store.dispatch(attachmentDriveSavesActions.progress({ attachmentID: 'ID1', percentage: 30 }));
        });

        expect(result.current).toBe(before);
    });
});
