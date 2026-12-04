import type { Draft } from '@reduxjs/toolkit';

import { cancelSendMessage, sent } from '@proton/mail-message/store/messages/draft/messagesDraftActions';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';
import { MESSAGE_FLAGS } from '@proton/shared/lib/mail/constants';
import { isDraft, isSent } from '@proton/shared/lib/mail/messages';

import { updateListedMessage } from '../elementsReducers';
import { elementsReducer } from '../elementsSlice';
import type { ElementsState } from '../elementsTypes';
import {
    MESSAGE_ID,
    generateElementContextIdentifier,
    setupMessageFromConversation,
} from './elementsReducer.test.helpers';

const draftLabelIDs = [MAILBOX_LABEL_IDS.DRAFTS, MAILBOX_LABEL_IDS.ALL_DRAFTS, MAILBOX_LABEL_IDS.ALL_MAIL];
const sentLabelIDs = [MAILBOX_LABEL_IDS.SENT, MAILBOX_LABEL_IDS.ALL_SENT, MAILBOX_LABEL_IDS.ALL_MAIL];

const draftTime = 1000;
const sentTime = 2000;

const makeState = (overrides: Partial<Draft<ElementsState>> = {}): Draft<ElementsState> => {
    return {
        elements: {},
        orderedSearchResultIDs: {},
        optimisticallyDeletedIDs: {},
        total: {},
        bypassFilter: [],
        params: {
            labelID: MAILBOX_LABEL_IDS.ALL_MAIL,
            categoryIDs: [],
            conversationMode: false,
            filter: {},
            sort: { sort: 'Time', desc: true },
            search: { keyword: 'report' },
        },
        taskRunning: { labelIDs: [], timeoutID: undefined },
        ...overrides,
    } as unknown as Draft<ElementsState>;
};

const makeListedDraft = () => {
    return {
        ...setupMessageFromConversation({ messageID: MESSAGE_ID, unreadState: 'read', labelIDs: draftLabelIDs }),
        Flags: 0,
        Time: draftTime,
        Subject: 'Quarterly report',
    } as Message;
};

const makeSentMessage = (messageID = MESSAGE_ID) => {
    return {
        ...setupMessageFromConversation({
            messageID,
            unreadState: 'read',
            labelIDs: sentLabelIDs,
            flags: MESSAGE_FLAGS.FLAG_SENT,
        }),
        Time: sentTime,
        Subject: 'Quarterly report',
        Body: 'encrypted body',
    } as Message;
};

describe('updateListedMessage', () => {
    it('turns the listed draft into a sent message', () => {
        const state = makeState({ elements: { [MESSAGE_ID]: makeListedDraft() } });

        updateListedMessage(state, { type: 'message/send/sent', payload: makeSentMessage() });

        const element = state.elements[MESSAGE_ID] as Message;
        expect(isDraft(element)).toBe(false);
        expect(isSent(element)).toBe(true);
        expect(element.LabelIDs).toEqual(sentLabelIDs);
        expect(element.Time).toBe(sentTime);
        expect(element.Subject).toBe('Quarterly report');
    });

    it('keeps the body of the sent message out of the list', () => {
        const state = makeState({ elements: { [MESSAGE_ID]: makeListedDraft() } });

        updateListedMessage(state, { type: 'message/send/sent', payload: makeSentMessage() });

        expect((state.elements[MESSAGE_ID] as Message).Body).toBeUndefined();
    });

    it('does not add a message the list does not show', () => {
        const state = makeState({ elements: { [MESSAGE_ID]: makeListedDraft() } });

        updateListedMessage(state, { type: 'message/send/sent', payload: makeSentMessage('message-not-listed') });

        expect(Object.keys(state.elements)).toEqual([MESSAGE_ID]);
    });

    it('moves the message from the drafts total to the sent total', () => {
        const draftsContext = generateElementContextIdentifier({ labelID: MAILBOX_LABEL_IDS.ALL_DRAFTS });
        const sentContext = generateElementContextIdentifier({ labelID: MAILBOX_LABEL_IDS.ALL_SENT });
        const state = makeState({
            elements: { [MESSAGE_ID]: makeListedDraft() },
            total: { [draftsContext]: 5, [sentContext]: 3 },
        });

        updateListedMessage(state, { type: 'message/send/sent', payload: makeSentMessage() });

        expect(state.total[draftsContext]).toBe(4);
        expect(state.total[sentContext]).toBe(4);
    });

    it('applies a send and its undo dispatched to the elements store', () => {
        const listedState = makeState({ elements: { [MESSAGE_ID]: makeListedDraft() } }) as ElementsState;

        const afterSend = elementsReducer.elements(listedState, sent(makeSentMessage()));
        expect(isSent(afterSend.elements[MESSAGE_ID] as Message)).toBe(true);

        const revertedDraft = { ...makeListedDraft(), Time: sentTime };
        const afterUndo = elementsReducer.elements(
            afterSend,
            cancelSendMessage.fulfilled(revertedDraft, 'request-id', { messageID: MESSAGE_ID })
        );
        expect(isDraft(afterUndo.elements[MESSAGE_ID] as Message)).toBe(true);
        expect((afterUndo.elements[MESSAGE_ID] as Message).LabelIDs).toEqual(draftLabelIDs);
    });
});
