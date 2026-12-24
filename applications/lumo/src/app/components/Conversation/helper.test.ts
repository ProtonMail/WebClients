import { configureStore } from '@reduxjs/toolkit';

import conversations from '../../redux/slices/core/conversations';
import messages from '../../redux/slices/core/messages';
import type { LumoDispatch } from '../../redux/store';
import { SearchService } from '../../services/search/searchService';
import type { Attachment } from '../../types';
import { Role } from '../../types';
import { buildQueryParamExternalToolsConfig, mergeConversationAttachmentsForTurns, sendMessage } from './helper';

describe('sendMessage draft acceptance', () => {
    const makeStore = (userId?: string) =>
        configureStore({ reducer: { conversations, messages, user: () => ({ value: { ID: userId } }) } });
    function send(onUserMessageAdded: () => void, navigateCallback: () => void, signal = new AbortController().signal) {
        return sendMessage({
            applicationContext: { api: vi.fn(), signal },
            newMessageData: { content: 'My draft', attachments: [] },
            conversationContext: {
                spaceId: 'space',
                conversationId: 'chat',
                allConversationAttachments: [],
                messageChain: [],
                contextFilters: [],
            },
            uiContext: { enableExternalTools: false, enableImageTools: false, onUserMessageAdded, navigateCallback },
            settingsContext: {},
        });
    }

    it('keeps the draft when preparing the search index fails before insertion', async () => {
        const store = makeStore('user');
        const onAdded = vi.fn();
        const navigate = vi.fn();
        const index = vi.spyOn(SearchService, 'get').mockImplementationOnce(() => {
            throw new Error('Index unavailable');
        });
        try {
            await expect(send(onAdded, navigate)(store.dispatch as LumoDispatch)).rejects.toThrow('Index unavailable');
            expect(store.getState().messages).toEqual({});
            expect(onAdded).not.toHaveBeenCalled();
            expect(navigate).not.toHaveBeenCalled();
        } finally {
            index.mockRestore();
        }
    });

    it('keeps the draft if the generation has been stopped before insertion', async () => {
        const store = makeStore();
        const onAdded = vi.fn();
        const navigate = vi.fn();
        await expect(
            send(onAdded, navigate, AbortSignal.abort())(store.dispatch as LumoDispatch)
        ).rejects.toMatchObject({
            name: 'AbortError',
        });
        expect(store.getState().messages).toEqual({});
        expect(onAdded).not.toHaveBeenCalled();
        expect(navigate).not.toHaveBeenCalled();
    });

    it('accepts the draft after inserting the user message and before navigating', async () => {
        const store = makeStore();
        const onAdded = vi.fn(() => {
            expect(Object.values(store.getState().messages)).toMatchObject([{ role: Role.User, content: 'My draft' }]);
        });
        const navigate = vi.fn(() => {
            expect(onAdded).toHaveBeenCalledOnce();
            throw new Error('Navigation failed');
        });
        await expect(send(onAdded, navigate)(store.dispatch as LumoDispatch)).rejects.toThrow('Navigation failed');
        expect(navigate).toHaveBeenCalledOnce();
    });
});

describe('buildQueryParamExternalToolsConfig', () => {
    it('replaces external tools with the safe allowlist on a ?q= first inference when external tools are enabled', () => {
        const config = buildQueryParamExternalToolsConfig(true, true);

        expect(config.externalTools).toEqual(['web_search', 'weather', 'stock', 'cryptocurrency', 'proton_info']);
        expect(config.externalTools).not.toContain('web_extract');
    });

    it('does not override external tools when external tools are disabled', () => {
        const config = buildQueryParamExternalToolsConfig(true, false);

        expect(config.externalTools).toBeUndefined();
    });

    it('does not override external tools on normal sends', () => {
        const config = buildQueryParamExternalToolsConfig(false, true);

        expect(config.externalTools).toBeUndefined();
    });
});

describe('mergeConversationAttachmentsForTurns', () => {
    it('replaces stale provisionals with send-time resolved attachments that share the same id', () => {
        const stale: Attachment = {
            id: 'mention-1',
            filename: 'report.docx',
            uploadedAt: '2026-01-01T00:00:00.000Z',
            rawBytes: 0,
        };
        const resolved: Attachment = {
            ...stale,
            markdown: 'Converted docx content',
            tokenCount: 10,
        };

        const merged = mergeConversationAttachmentsForTurns([stale], [resolved]);

        expect(merged).toHaveLength(1);
        expect(merged[0]?.markdown).toBe('Converted docx content');
    });

    it('appends newly resolved attachments that were not in the existing context', () => {
        const existing: Attachment = {
            id: 'upload-1',
            filename: 'notes.txt',
            uploadedAt: '2026-01-01T00:00:00.000Z',
            markdown: 'notes',
        };
        const resolvedFromMention: Attachment = {
            id: 'mention-2',
            filename: 'report.docx',
            uploadedAt: '2026-01-01T00:00:00.000Z',
            markdown: 'Converted docx content',
            conversationContext: true,
        };

        const merged = mergeConversationAttachmentsForTurns([existing], [existing, resolvedFromMention]);

        expect(merged).toHaveLength(2);
        expect(merged[1]?.id).toBe('mention-2');
        expect(merged[1]?.markdown).toBe('Converted docx content');
    });
});
