import { MIME_TYPES } from '@proton/shared/lib/constants';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';

import type { MessagesState } from '../messagesTypes';
import { draftSaved } from './messagesDraftActions';
import { draftSaved as draftSavedReducer } from './messagesDraftReducers';

const getState = (MIMEType: MIME_TYPES): MessagesState =>
    ({
        localID: {
            localID: 'localID',
            data: { ID: 'messageID', MIMEType } as Message,
            messageDocument: { initialized: true, plainText: 'content' },
        },
    }) as unknown as MessagesState;

const save = (state: MessagesState, MIMEType: MIME_TYPES) => {
    draftSavedReducer(
        state as any,
        draftSaved({ ID: 'localID', message: { ID: 'messageID', MIMEType, Attachments: [] } as unknown as Message })
    );
};

describe('draftSaved', () => {
    it('should drop the cached document when the draft is saved in another format', () => {
        const state = getState(MIME_TYPES.DEFAULT);

        save(state, MIME_TYPES.PLAINTEXT);

        expect(state.localID?.data?.MIMEType).toBe(MIME_TYPES.PLAINTEXT);
        expect(state.localID?.messageDocument).toBeUndefined();
    });

    it('should keep the cached document when the format is unchanged', () => {
        const state = getState(MIME_TYPES.PLAINTEXT);

        save(state, MIME_TYPES.PLAINTEXT);

        expect(state.localID?.messageDocument).toEqual({ initialized: true, plainText: 'content' });
    });
});
