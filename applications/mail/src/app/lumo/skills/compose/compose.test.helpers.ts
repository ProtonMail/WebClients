import { ToolInputError } from '@proton/llm/lib/lumoAgent/contracts/errors';
import type { ToolDefinition } from '@proton/llm/lib/lumoAgent/contracts/types';
import { createReferenceRegistry } from '@proton/llm/lib/lumoAgent/engine/referenceRegistry';
import type { MESSAGE_ACTIONS } from '@proton/mail-message/constants';
import type { RecipientType } from '@proton/mail-message/models/address';
import type { MessageState, PartialMessageState } from '@proton/mail-message/store/messages/messagesTypes';
import { MAILBOX_LABEL_IDS } from '@proton/shared/lib/constants';
import type { Recipient } from '@proton/shared/lib/interfaces/Address';
import type { ContactEmail } from '@proton/shared/lib/interfaces/contacts/Contact';
import type { Message } from '@proton/shared/lib/interfaces/mail/Message';

import type { DraftChangeability, MailToolDeps } from '../../toolModule';

/** An open composer that will take both a rewrite and a readdress. */
export const CHANGEABLE: DraftChangeability = {
    isOpen: true,
    isEditorReady: true,
    canReplaceBody: true,
    canReaddress: true,
};

const CLOSED: DraftChangeability = { isOpen: false, isEditorReady: false, canReplaceBody: false, canReaddress: false };

export const ADA: ContactEmail = { ID: 'CONTACT_1', Name: 'Ada Lovelace', Email: 'ada@example.com' } as ContactEmail;

export const decryptedParent = (id: string): MessageState =>
    ({
        localID: id,
        data: { ID: id, Subject: 'Booking', Sender: { Address: 'bob@example.com', Name: 'Bob' } },
        messageDocument: { initialized: true, document: window.document.createElement('div') },
    }) as unknown as MessageState;

/** The compose checks read no references, so any registry will do. */
export const CHECK_CONTEXT = { references: createReferenceRegistry() };

/** What `checkParams` threw; the engine only turns a ToolInputError into an error for the model. */
export const checkParamsRejection = <Params>(definition: ToolDefinition<Params>, params: Record<string, any>) => {
    let thrown: unknown;
    try {
        definition.checkParams!(params as Params, CHECK_CONTEXT);
    } catch (error) {
        thrown = error;
    }
    expect(thrown).toBeInstanceOf(ToolInputError);
    return (thrown as ToolInputError).message;
};

interface HarnessOptions {
    messages?: Record<string, MessageState>;
    conversations?: Record<string, { Messages: Message[] }>;
    onLoadConversation?: (id: string) => void;
    /** What each composer answers when asked what it will take; one not named here reads as closed. */
    changeability?: Record<string, DraftChangeability>;
    onInitializeMessage?: (id: string) => void;
    /** The composer id `composeDraft` adds to the store, as `onCompose` does; null for a refused compose. */
    opensComposer?: string | null;
    /** The folder the user is on; the Inbox unless the case says otherwise. */
    labelID?: string;
}

/** `composer-0` starts open, so a test that expects a newly opened composer fails if it names that one. */
export const composeHarness = ({
    messages = {},
    conversations = {},
    onLoadConversation,
    changeability = {},
    onInitializeMessage,
    opensComposer = 'composer-1',
    labelID = MAILBOX_LABEL_IDS.INBOX,
}: HarnessOptions = {}) => {
    const composed: { action: MESSAGE_ACTIONS; referenceMessage: PartialMessageState; bodyBeforeQuote?: string }[] = [];
    const written: { composerID: string; body: string }[] = [];
    const readdressed: { composerID: string; recipients: Partial<Record<RecipientType, Recipient[]>> }[] = [];
    const composers: Record<string, { ID: string }> = { 'composer-0': { ID: 'composer-0' } };

    const deps = {
        store: {
            getState: () => ({
                composers: { composers },
                messages,
                conversations,
                elements: { elements: {}, params: { labelID } },
            }),
        },
        getContactEmails: () => [ADA],
        loadConversation: async (id: string) => {
            onLoadConversation?.(id);
        },
        initializeMessage: async (id: string) => {
            onInitializeMessage?.(id);
        },
        composeDraft: async (params: (typeof composed)[number]) => {
            composed.push(params);
            if (opensComposer) {
                composers[opensComposer] = { ID: opensComposer };
            }
        },
        getDraftChangeability: (composerID: string) => changeability[composerID] ?? CLOSED,
        writeDraftBody: (composerID: string, body: string) => {
            written.push({ composerID, body });
            return true;
        },
        setDraftRecipients: (composerID: string, recipients: Partial<Record<RecipientType, Recipient[]>>) => {
            readdressed.push({ composerID, recipients });
        },
    } as unknown as MailToolDeps;

    return { deps, references: createReferenceRegistry(), composed, written, readdressed };
};
