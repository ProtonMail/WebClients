import { Virtualizer } from '@tanstack/react-virtual';
import { act, renderHook } from '@testing-library/react';

import type { Message } from '../../../types';
import { Role } from '../../../types';
import { useIdleMessageMeasurement } from './useIdleMessageMeasurement';

it.each([
    'stayed still',
    'scrolled',
    'changed width',
    'changed height',
    'reported a stale offset',
    'started seeking',
    'unmounted',
])('commits an idle measurement only if the viewport stayed still (%s)', (view) => {
    const scroll = document.createElement('div');
    const column = document.createElement('div');
    const row = document.createElement('div');
    Object.defineProperty(scroll, 'clientHeight', { value: 100, configurable: true });
    Object.defineProperty(column, 'clientWidth', { value: 700, configurable: true });
    const messages: Message[] = Array.from({ length: 16 }, (_, index) => ({
        id: String(index),
        conversationId: 'long-chat',
        createdAt: '2026-12-10',
        role: Role.Assistant,
        content: 'Answer',
    }));
    const virtualizer = new Virtualizer<HTMLDivElement, Element>({
        count: messages.length,
        estimateSize: () => 120,
        getScrollElement: () => scroll,
        initialRect: { width: 700, height: 100 },
        scrollToFn: vi.fn(),
        observeElementRect: vi.fn(),
        observeElementOffset: vi.fn(),
    });
    const requestIdle = vi.fn((_callback: IdleRequestCallback) => 1);
    const applyMeasurement = vi.fn();
    const isScrollStable = vi.fn(() => true);
    vi.useFakeTimers({ toFake: ['requestAnimationFrame', 'cancelAnimationFrame'] });
    vi.stubGlobal('requestIdleCallback', requestIdle);
    vi.stubGlobal('cancelIdleCallback', vi.fn());

    try {
        const { result, unmount } = renderHook(() =>
            useIdleMessageMeasurement({
                enabled: true,
                messages,
                scrollRef: { current: scroll },
                columnRef: { current: column },
                virtualizer,
                isScrollStable,
                hasMeasurement: () => false,
                applyMeasurement,
            })
        );
        act(() => requestIdle.mock.calls[0][0]({ didTimeout: false, timeRemaining: () => 10 }));
        expect(result.current.messageToMeasure).toBe(messages[5]);
        result.current.setMeasurementElement(row);
        expect(row.inert).toBe(true);

        if (view === 'scrolled') scroll.scrollTop = 80;
        if (view === 'changed width') Object.defineProperty(column, 'clientWidth', { value: 640 });
        if (view === 'changed height') Object.defineProperty(scroll, 'clientHeight', { value: 80 });
        if (view === 'reported a stale offset') virtualizer.scrollOffset = 25;
        if (view === 'started seeking') isScrollStable.mockReturnValue(false);
        if (view === 'unmounted') unmount();
        act(() => {
            vi.advanceTimersByTime(50);
        });

        if (view === 'stayed still') expect(applyMeasurement).toHaveBeenCalledExactlyOnceWith(messages[5], row);
        else expect(applyMeasurement).not.toHaveBeenCalled();
        if (view !== 'unmounted') {
            expect(result.current.messageToMeasure).toBeUndefined();
            unmount();
        }
    } finally {
        vi.unstubAllGlobals();
        vi.useRealTimers();
    }
});
