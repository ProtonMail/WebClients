import { act, fireEvent, renderHook } from '@testing-library/react';

import type { Message } from '../../../types';
import { Role } from '../../../types';
import { estimateMessageHeight } from './estimateMessageHeight';
import { useVirtualMessageChain } from './useVirtualMessageChain';

const viewportHeight = 720;
const layout = { metrics: { lineHeight: 20, charactersPerLine: 72 } };
const initialPosition = { kind: 'following' } as const;
const messages: Message[] = Array.from({ length: 16 }, (_, index) => ({
    id: String(index),
    conversationId: 'long-chat',
    createdAt: '2026-12-10',
    role: Role.Assistant,
    content: 'Answer',
}));

/** Supply the geometry Happy DOM cannot infer, with the transcript initially at the end. */
function createTranscript(scrollHeight: number) {
    const scroll = document.createElement('div');
    const column = document.createElement('div');
    scroll.append(column);
    document.body.append(scroll);
    Object.defineProperties(scroll, {
        offsetHeight: { value: viewportHeight },
        offsetWidth: { value: 720 },
        clientHeight: { value: viewportHeight },
        scrollHeight: { value: scrollHeight },
    });
    scroll.scrollTop = scrollHeight - viewportHeight;
    // Happy DOM does not clamp scrollTo to the content height.
    vi.spyOn(scroll, 'scrollTo').mockImplementation(() => {});
    vi.stubGlobal('requestIdleCallback', vi.fn());
    vi.stubGlobal('cancelIdleCallback', vi.fn());
    return { scroll, column, scrollRef: { current: scroll } };
}

it('reveals a long conversation at the bottom when its final row has no height', () => {
    const { scroll, column, scrollRef } = createTranscript(15 * estimateMessageHeight(messages[0], layout.metrics));
    let measured = false;

    try {
        const { result, unmount } = renderHook(() => {
            const chain = useVirtualMessageChain(messages, scrollRef, initialPosition, false, false, layout);
            chain.columnRef.current = column;
            if (!measured) {
                // The DOM reports a zero-height row for a message the active flags suppress.
                chain.virtualizer.getTotalSize();
                chain.virtualizer.resizeItem(messages.length - 1, 0);
                chain.virtualizer.scrollOffset = scroll.scrollTop;
                measured = true;
            }
            chain.virtualizer.getVirtualItems();
            return chain;
        });

        expect(result.current.virtualizer.measurementsCache.at(-1)?.size).toBe(0);
        expect(result.current.virtualizer.range?.endIndex).toBe(14);
        expect(result.current.isPositioned).toBe(true);
        unmount();
    } finally {
        vi.unstubAllGlobals();
        scroll.remove();
    }
});

it('enters history only after scroll input and lets End return to the latest reply', () => {
    const { scroll, column, scrollRef } = createTranscript(16 * estimateMessageHeight(messages[0], layout.metrics));
    const endOffset = scroll.scrollTop;

    try {
        const { result, unmount } = renderHook(() => {
            const chain = useVirtualMessageChain(messages, scrollRef, initialPosition, false, false, layout);
            chain.columnRef.current = column;
            chain.virtualizer.getVirtualItems();
            return chain;
        });

        expect(result.current.isPositioned).toBe(true);
        scroll.scrollTop = endOffset - 100;
        fireEvent.scroll(scroll);
        expect(result.current.showScrollIndicator).toBe(false);

        fireEvent.wheel(scroll);
        scroll.scrollTop = endOffset - 250;
        fireEvent.scroll(scroll);
        expect(result.current.showScrollIndicator).toBe(true);

        const scrollToEnd = vi.spyOn(result.current.virtualizer, 'scrollToEnd');
        fireEvent.keyDown(scroll, { key: 'End' });
        expect(scrollToEnd).toHaveBeenCalledWith({ behavior: 'instant' });
        expect(result.current.showScrollIndicator).toBe(false);
        unmount();
    } finally {
        vi.unstubAllGlobals();
        scroll.remove();
    }
});

it('holds an unloaded reservation through decryption and uses the real height after measurement', () => {
    const unloaded = { ...messages[0], content: undefined };
    const initialMessages = [unloaded, ...messages.slice(1)];
    const { scroll, column, scrollRef } = createTranscript(
        initialMessages.reduce((height, message) => height + estimateMessageHeight(message, layout.metrics), 0)
    );

    try {
        const { result, rerender, unmount } = renderHook(
            ({ rows }) => {
                const chain = useVirtualMessageChain(rows, scrollRef, initialPosition, false, false, layout);
                chain.columnRef.current = column;
                chain.virtualizer.getVirtualItems();
                return chain;
            },
            { initialProps: { rows: initialMessages } }
        );

        expect(result.current.virtualizer.measurementsCache[0].size).toBe(216);
        rerender({ rows: [...messages] });
        expect(result.current.virtualizer.measurementsCache[0].size).toBe(216);

        act(() => result.current.virtualizer.resizeItem(0, 96));
        expect(result.current.virtualizer.measurementsCache[0].size).toBe(96);
        unmount();
    } finally {
        vi.unstubAllGlobals();
        scroll.remove();
    }
});
