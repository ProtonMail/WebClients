import { addLocale, useLocale } from 'ttag';

import { type Conversation, ConversationStatus } from '../types';
import {
    getConversationDisplayTitle,
    isPlaceholderConversationTitle,
    mergeConversationFromRemote,
    shouldPreserveLocalConversationTitle,
} from './conversationTitle';

const createConversation = (overrides: Partial<Conversation> = {}): Conversation => ({
    id: 'conv-1',
    spaceId: 'space-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: '2026-01-01T00:00:00.000Z',
    title: '',
    status: ConversationStatus.COMPLETED,
    ...overrides,
});

describe('conversationTitle', () => {
    it('localizes only the empty title and recognizes legacy placeholders during sync', () => {
        addLocale('de_DE', {
            charset: 'utf-8',
            headers: { 'plural-forms': 'nplurals=2; plural=(n != 1);' },
            contexts: { 'collider_2025: Placeholder': { 'New chat': ['Neuer Chat'] } },
        });
        useLocale('de_DE');
        try {
            expect(getConversationDisplayTitle('')).toBe('Neuer Chat');
            expect(getConversationDisplayTitle('New chat')).toBe('New chat');
            expect(isPlaceholderConversationTitle('Neuer Chat')).toBe(true);
            expect(isPlaceholderConversationTitle('New chat')).toBe(true);
        } finally {
            useLocale('en_US');
        }
    });

    it('treats empty and English new-chat titles as placeholders', () => {
        expect(isPlaceholderConversationTitle('New chat')).toBe(true);
        expect(isPlaceholderConversationTitle('  New chat  ')).toBe(true);
        expect(isPlaceholderConversationTitle('')).toBe(true);
    });

    it('does not treat generated titles as placeholders', () => {
        expect(isPlaceholderConversationTitle('Budget planning tips')).toBe(false);
    });

    it.each(['', 'New chat'])('preserves a generated local title over a stale remote title "%s"', (title) => {
        const local = createConversation({ title: 'Budget planning tips' });
        const remote = createConversation({ title });

        expect(shouldPreserveLocalConversationTitle(local, remote)).toBe(true);
    });

    it('accepts a remote title while an untitled local chat is generating', () => {
        const local = createConversation({ status: ConversationStatus.GENERATING });
        const remote = createConversation({ title: 'Winter trip' });

        const { conversation, preserveLocalTitle } = mergeConversationFromRemote(local, remote);

        expect(preserveLocalTitle).toBe(false);
        expect(conversation.title).toBe(remote.title);
        expect(conversation.status).toBe(ConversationStatus.GENERATING);
    });

    it('preserves a streamed title while the conversation is generating', () => {
        const local = createConversation({
            title: 'Streaming title',
            status: ConversationStatus.GENERATING,
        });
        const remote = createConversation({ title: 'New chat' });

        expect(shouldPreserveLocalConversationTitle(local, remote)).toBe(true);
    });

    it('does not preserve when remote already has the same title', () => {
        const local = createConversation({ title: 'Shared title' });
        const remote = createConversation({ title: 'Shared title' });

        expect(shouldPreserveLocalConversationTitle(local, remote)).toBe(false);
    });

    it('merges remote metadata without overwriting a preserved local title', () => {
        const local = createConversation({
            title: 'Budget planning tips',
            starred: false,
            status: ConversationStatus.GENERATING,
        });
        const remote = createConversation({
            title: '',
            starred: true,
            status: ConversationStatus.COMPLETED,
        });

        const { conversation, preserveLocalTitle } = mergeConversationFromRemote(local, remote);

        expect(preserveLocalTitle).toBe(true);
        expect(conversation.title).toBe('Budget planning tips');
        expect(conversation.starred).toBe(true);
        expect(conversation.status).toBe(ConversationStatus.GENERATING);
    });
});
