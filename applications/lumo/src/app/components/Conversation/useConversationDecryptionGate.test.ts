import { act, renderHook } from '@testing-library/react';

import { type Message, Role } from '../../types';
import { MAX_CENTRAL_DECRYPTION_WAIT_MS, useConversationDecryptionGate } from './useConversationDecryptionGate';

const shell = (id: string): Message => ({
    id,
    conversationId: 'conversation-1',
    createdAt: '2026-12-03',
    role: Role.Assistant,
    status: 'succeeded',
});

const decrypted = (id: string): Message => ({ ...shell(id), content: 'Hello' });

type Props = Parameters<typeof useConversationDecryptionGate>[0];

const baseProps: Props = {
    conversationId: 'conversation-1',
    messageChain: [],
    isSynced: true,
    isPulling: false,
    listedMessageCount: undefined,
    messageLoadFailures: {},
    isGenerating: false,
};

const renderGate = (props: Partial<Props> = {}) =>
    renderHook((p: Props) => useConversationDecryptionGate(p), { initialProps: { ...baseProps, ...props } });

describe('useConversationDecryptionGate', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('keeps the indicator until the newest message is decrypted', () => {
        const { result, rerender } = renderGate({ isSynced: false });
        expect(result.current).toBe(true);

        rerender({ ...baseProps, isPulling: true });
        expect(result.current).toBe(true);

        rerender({ ...baseProps, isPulling: true, messageChain: [decrypted('a'), shell('b')] });
        expect(result.current).toBe(true);

        rerender({ ...baseProps, messageChain: [shell('a'), decrypted('b')] });
        expect(result.current).toBe(false);
    });

    it('does not hide the conversation again once it has been shown', () => {
        const { result, rerender } = renderGate({ messageChain: [decrypted('a')] });
        expect(result.current).toBe(false);

        rerender({ ...baseProps, messageChain: [decrypted('a'), shell('b')], isPulling: true });
        expect(result.current).toBe(false);
    });

    it('shows a conversation the server listed as empty without waiting', () => {
        const { result, rerender } = renderGate({ isPulling: true, listedMessageCount: 0 });
        expect(result.current).toBe(true);

        rerender({ ...baseProps, listedMessageCount: 0 });
        expect(result.current).toBe(false);
    });

    it('never shows while generating', () => {
        const { result } = renderGate({ isGenerating: true });
        expect(result.current).toBe(false);
    });

    it('shows the conversation if loading the message list times out', () => {
        const { result } = renderGate();
        expect(result.current).toBe(true);

        act(() => {
            vi.advanceTimersByTime(MAX_CENTRAL_DECRYPTION_WAIT_MS);
        });
        expect(result.current).toBe(false);
    });

    it('waits again when switching to another conversation', () => {
        const { result, rerender } = renderGate({ messageChain: [decrypted('a')] });
        expect(result.current).toBe(false);

        rerender({ ...baseProps, conversationId: 'conversation-2', messageChain: [] });
        expect(result.current).toBe(true);
    });
});
