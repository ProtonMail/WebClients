import React, { createRef, useContext } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';

import { type Message, Role } from '../../../types';
import { MessageChainAutoScrollContext } from './MessageChainAutoScrollContext';
import { MessageChainComponent } from './MessageChainComponent';

vi.mock('./message/MessageComponent', () => ({
    MessageComponent: () => {
        const scrollFollowingPoll = useContext(MessageChainAutoScrollContext);
        return <div data-poll-scroll={scrollFollowingPoll === undefined ? 'virtual-anchor' : 'following'}>Answer</div>;
    },
}));
vi.mock('./ScrollToBottomButton/ScrollToBottomButton', () => ({
    ScrollToBottomButton: ({ show }: { show: boolean }) => <button aria-label="Scroll indicator" hidden={!show} />,
}));
vi.mock('./clipboard', () => ({ prepareSelectedContentForCopy: vi.fn() }));

it.each([
    { contents: Array.from({ length: 16 }, () => 'Answer'), width: 576, lineHeight: 20, mode: 'full' },
    { contents: ['Answer\n'.repeat(300)], width: 576, lineHeight: 20, mode: 'virtual' },
    { contents: ['a'.repeat(12000)], width: 576, lineHeight: 20, mode: 'full' },
    { contents: ['a'.repeat(12000)], width: 240, lineHeight: 20, mode: 'virtual' },
    { contents: ['a'.repeat(12000)], width: 576, lineHeight: 40, mode: 'virtual' },
])('renders $mode at $width pixels with $lineHeight-pixel text lines', ({ contents, width, lineHeight, mode }) => {
    const messageChainRef = createRef<HTMLDivElement>();
    const otherRef = createRef<HTMLDivElement>();
    const messages: Message[] = contents.map((content, index) => ({
        id: String(index),
        role: Role.Assistant,
        conversationId: 'conversation',
        createdAt: '2026-12-10',
        content,
    }));

    const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockImplementation(function (
        this: HTMLElement
    ) {
        return this.classList.contains('lumo-message-chain__sizing') ? width : 0;
    });
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        return this.parentElement?.classList.contains('lumo-message-chain__sizing')
            ? new DOMRect(0, 0, 8, lineHeight)
            : new DOMRect();
    });

    try {
        const view = render(
            <MessageChainComponent
                messageChainRef={messageChainRef}
                sourcesContainerRef={otherRef}
                composerContainerRef={otherRef}
                messageChain={messages}
                conversationId="conversation"
                handleRegenerateMessage={vi.fn()}
                handleEditMessage={vi.fn()}
                getSiblingInfo={() => ({ idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() })}
                handleOpenSources={vi.fn()}
                handleOpenFiles={vi.fn()}
                handleOpenFilePreview={vi.fn()}
                virtualizeLongHistory
            />
        );

        expect(messageChainRef.current).toHaveAttribute('data-rendering-mode', mode);
        if (mode === 'full') expect(screen.getAllByText('Answer')).toHaveLength(messages.length);
        view.unmount();
    } finally {
        rect.mockRestore();
        clientWidth.mockRestore();
    }
});

it('coalesces replay mutations and updates the indicator only after layout', () => {
    const observers: MutationCallback[] = [];
    const frames: FrameRequestCallback[] = [];
    const originalObserver = window.MutationObserver;
    const disconnect = vi.fn();
    window.MutationObserver = vi.fn().mockImplementation(function (callback: MutationCallback) {
        observers.push(callback);
        return { observe: vi.fn(), disconnect };
    });
    const animationFrame = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((callback) => {
        frames.push(callback);
        return frames.length;
    });
    const cancelAnimationFrame = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {});
    const scrollToDescriptor = Object.getOwnPropertyDescriptor(HTMLElement.prototype, 'scrollTo');
    Object.defineProperty(HTMLElement.prototype, 'scrollTo', { configurable: true, value: vi.fn() });
    const messageChainRef = createRef<HTMLDivElement>();
    const otherRef = createRef<HTMLDivElement>();
    try {
        const view = render(
            <MessageChainComponent
                messageChainRef={messageChainRef}
                sourcesContainerRef={otherRef}
                composerContainerRef={otherRef}
                messageChain={[{ id: 'answer', content: 'Answer' } as Message]}
                isGenerating
                conversationId="conversation"
                handleRegenerateMessage={vi.fn()}
                handleEditMessage={vi.fn()}
                getSiblingInfo={() => ({ idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() })}
                handleOpenSources={vi.fn()}
                handleOpenFiles={vi.fn()}
                handleOpenFilePreview={vi.fn()}
            />
        );
        const container = messageChainRef.current!;
        Object.defineProperties(container, {
            scrollHeight: { configurable: true, value: 800 },
            clientHeight: { configurable: true, value: 100 },
        });
        frames.length = 0;
        animationFrame.mockClear();
        const observer = observers.at(-1)!;
        act(() => {
            for (let index = 0; index < 100; index++) observer([], {} as MutationObserver);
        });
        expect(animationFrame).toHaveBeenCalledTimes(1);
        expect(screen.getByLabelText('Scroll indicator').hasAttribute('hidden')).toBe(true);
        act(() => frames.shift()!(0));
        expect(screen.getByLabelText('Scroll indicator').hasAttribute('hidden')).toBe(false);
        container.scrollTop = 700;
        fireEvent.scroll(container);
        act(() => frames.shift()!(0));
        expect(screen.getByLabelText('Scroll indicator').hasAttribute('hidden')).toBe(true);
        view.unmount();
        expect(disconnect).toHaveBeenCalled();
    } finally {
        window.MutationObserver = originalObserver;
        animationFrame.mockRestore();
        cancelAnimationFrame.mockRestore();
        if (scrollToDescriptor) {
            Object.defineProperty(HTMLElement.prototype, 'scrollTo', scrollToDescriptor);
        } else {
            Reflect.deleteProperty(HTMLElement.prototype, 'scrollTo');
        }
    }
});

it('keeps the same message and offset when a streaming reply pushes the transcript over the cutoff', () => {
    const messageChainRef = createRef<HTMLDivElement>();
    const otherRef = createRef<HTMLDivElement>();
    const messages: Message[] = Array.from({ length: 20 }, (_, index) => ({
        id: String(index),
        role: Role.Assistant,
        conversationId: 'conversation',
        createdAt: '2026-12-10',
        content: index === 19 ? 'Long reply\n'.repeat(300) : 'Answer',
    }));

    // Model different row heights before and after the switch so keeping the same scrollTop would fail.
    const clientWidth = vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(576);
    const rect = vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(function (this: Element) {
        if (this.parentElement?.classList.contains('lumo-message-chain__sizing')) return new DOMRect(0, 0, 8, 20);
        const scroll = messageChainRef.current;
        if (scroll && this instanceof HTMLElement && this.parentElement) {
            if (this.matches('.lumo-message-chain__row, .lumo-message-chain__virtual-row[data-index]')) {
                const isVirtual = this.classList.contains('lumo-message-chain__virtual-row');
                const siblings = [...this.parentElement.children].filter((row) =>
                    row.matches(
                        '.lumo-message-chain__row, .lumo-message-chain__virtual-row[data-index], .lumo-message-chain__gap'
                    )
                );
                const height = isVirtual ? 90 : 100;
                const top = siblings.slice(0, siblings.indexOf(this)).reduce((sum, row) => {
                    return (
                        sum +
                        (row instanceof HTMLElement && row.style.blockSize ? parseFloat(row.style.blockSize) : height)
                    );
                }, 0);
                return new DOMRect(0, top - scroll.scrollTop, 576, height);
            }
        }
        return new DOMRect();
    });
    vi.stubGlobal('requestIdleCallback', vi.fn());
    vi.stubGlobal('cancelIdleCallback', vi.fn());

    let unmount: (() => void) | undefined;
    try {
        const props = {
            messageChainRef,
            sourcesContainerRef: otherRef,
            composerContainerRef: otherRef,
            messageChain: messages,
            conversationId: 'conversation',
            handleRegenerateMessage: vi.fn(),
            handleEditMessage: vi.fn(),
            getSiblingInfo: () => ({ idx: 0, count: 1, onPrev: vi.fn(), onNext: vi.fn() }),
            handleOpenSources: vi.fn(),
            handleOpenFiles: vi.fn(),
            handleOpenFilePreview: vi.fn(),
            virtualizeLongHistory: true,
        };
        const view = render(<MessageChainComponent {...props} isGenerating />);
        unmount = view.unmount;
        const scroll = messageChainRef.current!;
        Object.defineProperties(scroll, {
            clientHeight: { value: 720 },
            offsetHeight: { value: 720 },
            offsetWidth: { value: 576 },
            scrollHeight: { value: 8000 },
        });
        vi.spyOn(scroll, 'scrollTo').mockImplementation((options: ScrollToOptions | number, y?: number) => {
            const top = typeof options === 'number' ? y : options.top;
            if (top !== undefined) scroll.scrollTop = Math.min(top, scroll.scrollHeight - scroll.clientHeight);
        });

        expect(scroll).toHaveAttribute('data-rendering-mode', 'full');
        expect(scroll.querySelector('[data-poll-scroll]')).toHaveAttribute('data-poll-scroll', 'following');
        fireEvent.wheel(scroll, { deltaY: -100 });
        scroll.scrollTop = 225;
        fireEvent.scroll(scroll);
        expect(scroll.querySelectorAll('.lumo-message-chain__row')[2].getBoundingClientRect().top).toBe(-25);

        view.rerender(<MessageChainComponent {...props} isGenerating={false} />);

        expect(scroll).toHaveAttribute('data-rendering-mode', 'virtual');
        expect(scroll.querySelector('[data-poll-scroll]')).toHaveAttribute('data-poll-scroll', 'virtual-anchor');
        expect(
            scroll.querySelector('.lumo-message-chain__virtual-row[data-index="2"]')?.getBoundingClientRect().top
        ).toBe(-25);
        expect(scroll.scrollTop).toBe(205);
        expect(screen.getByLabelText('Scroll indicator')).not.toHaveAttribute('hidden');
    } finally {
        unmount?.();
        rect.mockRestore();
        clientWidth.mockRestore();
        vi.unstubAllGlobals();
    }
});
