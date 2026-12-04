import { act } from '@testing-library/react';

import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';

import { renderHook } from '../../helpers/tests/render';
import { attachmentDriveSavesActions } from '../../store/attachmentDriveSaves/attachmentDriveSavesSlice';
import { useSavingAttachmentIDs } from './useAttachmentDriveSaveStates';

const attachments = [{ ID: 'ID1' }, { ID: 'ID2' }] as Attachment[];

describe('useSavingAttachmentIDs', () => {
    it('the saving IDs keep the same array when only a percentage changes', async () => {
        const { result, store } = await renderHook({
            useCallback: () => useSavingAttachmentIDs(attachments),
            init: (store) => {
                store.dispatch(attachmentDriveSavesActions.start('ID1'));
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
