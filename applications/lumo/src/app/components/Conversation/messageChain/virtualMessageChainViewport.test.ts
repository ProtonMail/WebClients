import { Virtualizer } from '@tanstack/react-virtual';
import { fireEvent } from '@testing-library/react';

import { type Message, Role } from '../../../types';
import { createVirtualMessageViewport } from './virtualMessageChainViewport';

type ResizeEntry = Pick<ResizeObserverEntry, 'target' | 'contentRect'>;

/** Use real DOM events and TanStack offsets, with explicit sizes because Happy DOM does not lay out the transcript. */
function createTranscriptViewport() {
    const scroll = document.createElement('div');
    const column = document.createElement('div');
    const row = document.createElement('div');
    const placeholder = document.createElement('div');
    const editor = document.createElement('textarea');
    row.dataset.index = '3';
    placeholder.dataset.index = '4';
    placeholder.dataset.scrollPlaceholder = 'true';
    row.append(editor);
    column.append(row, placeholder);
    scroll.append(column);
    Object.defineProperties(scroll, { clientHeight: { value: 100 }, scrollHeight: { value: 1200 } });
    Object.defineProperty(column, 'clientWidth', { configurable: true, value: 700 });
    scroll.scrollTop = 1100;
    vi.spyOn(row, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, -10, 700, 80));
    const messages: Message[] = Array.from({ length: 10 }, (_, index) => ({
        id: String(index),
        conversationId: 'chat',
        createdAt: '2026-12-10',
        role: Role.Assistant,
        content: 'Answer',
    }));
    const indexes = new Map(messages.map((message, index) => [message.id, index]));
    const virtualizer = new Virtualizer<HTMLDivElement, Element>({
        count: messages.length,
        estimateSize: () => 120,
        getScrollElement: () => scroll,
        observeElementOffset: vi.fn(),
        observeElementRect: vi.fn(),
        scrollToFn: vi.fn(),
        isScrollingResetDelay: 50,
        initialRect: { width: 700, height: 100 },
    });
    virtualizer.scrollElement = scroll;
    virtualizer.targetWindow = window;
    virtualizer.scrollRect = { width: 700, height: 100 };
    virtualizer.scrollOffset = scroll.scrollTop;

    const disconnect = vi.fn();
    let resize = (_entries: ResizeEntry[]) => {};
    vi.stubGlobal(
        'ResizeObserver',
        class {
            constructor(callback: (entries: ResizeEntry[]) => void) {
                resize = callback;
            }
            observe() {}
            disconnect = disconnect;
        }
    );
    const setShowScrollIndicator = vi.fn();
    const clearIdleMeasurements = vi.fn();
    const measureRow = vi.fn(() => 80);
    const viewport = createVirtualMessageViewport({
        getColumn: () => column,
        getMessageLookup: () => ({ messages, indexes }),
        setOffscreenBounds: vi.fn(),
        setShowScrollIndicator,
        measureRow,
        clearIdleMeasurements,
    });
    const attach = (isPrinting = false, layoutSample?: HTMLElement) =>
        viewport.attach({ scroll, column, layoutSample, virtualizer, isPositioned: true, isPrinting });

    return {
        viewport,
        scroll,
        column,
        virtualizer,
        attach,
        editor,
        row,
        disconnect,
        resize: (entries: ResizeEntry[] = []) => resize(entries),
        setShowScrollIndicator,
        clearIdleMeasurements,
        measureRow,
    };
}

beforeEach(() => {
    vi.useFakeTimers({
        toFake: ['setTimeout', 'clearTimeout', 'requestAnimationFrame', 'cancelAnimationFrame', 'performance'],
    });
    vi.advanceTimersByTime(1);
});

afterEach(() => {
    vi.unstubAllGlobals();
    vi.useRealTimers();
});

it('retains a focused row until focus leaves the transcript', () => {
    const { viewport, editor, row, attach } = createTranscriptViewport();
    const detach = attach();

    fireEvent.focusIn(editor);
    expect(viewport.focusedMessage).toBe('3');

    fireEvent.focusOut(editor, { relatedTarget: row });
    expect(viewport.focusedMessage).toBe('3');
    fireEvent.focusOut(editor, { relatedTarget: document.body });
    expect(viewport.focusedMessage).toBeUndefined();
    detach();
});

it('keeps the native End key behavior inside an editor and follows the latest reply when the transcript has focus', () => {
    const { viewport, scroll, editor, virtualizer, attach, setShowScrollIndicator } = createTranscriptViewport();
    const detach = attach();
    fireEvent.wheel(scroll);
    scroll.scrollTop = 400;
    fireEvent.scroll(scroll);
    expect(viewport.retainedAnchor).toBe('3');
    expect(setShowScrollIndicator).toHaveBeenLastCalledWith(true);

    const scrollToEnd = vi.spyOn(virtualizer, 'scrollToEnd');
    fireEvent.keyDown(editor, { key: 'End' });
    expect(scrollToEnd).not.toHaveBeenCalled();
    fireEvent.keyDown(scroll, { key: 'End' });
    expect(scrollToEnd).toHaveBeenCalledExactlyOnceWith({ behavior: 'instant' });
    expect(setShowScrollIndicator).toHaveBeenLastCalledWith(false);
    expect(viewport.retainedAnchor).toBeUndefined();
    detach();
});

it('only enters fast-scroll mode after user input and releases the mounted rows when scrolling stops', () => {
    const { viewport, scroll, attach, virtualizer } = createTranscriptViewport();
    viewport.setSeekEnabled(true);
    const unsubscribe = viewport.observeScrollOffset(virtualizer, (offset, isScrolling) => {
        virtualizer.scrollOffset = offset;
        virtualizer.isScrolling = isScrolling;
    });
    const detach = attach();

    scroll.scrollTop = 900;
    fireEvent.scroll(scroll);
    expect(viewport.scrollSeekRows).toBeNull();

    fireEvent.wheel(scroll);
    scroll.scrollTop = 700;
    fireEvent.scroll(scroll);
    expect(viewport.scrollSeekRows).toEqual(new Set(['3']));

    vi.advanceTimersByTime(150);
    expect(viewport.scrollSeekRows).toBeNull();
    detach();
    unsubscribe?.();
});

it('waits for scroll to settle before discarding the old width measurements', () => {
    const { virtualizer, viewport, scroll, column, attach, resize, clearIdleMeasurements, measureRow } =
        createTranscriptViewport();
    const detach = attach();
    virtualizer.isScrolling = true;
    Object.defineProperty(column, 'clientWidth', { value: 640 });
    resize();
    expect(viewport.isScrollStable(700)).toBe(false);
    vi.advanceTimersByTime(200);
    expect(clearIdleMeasurements).not.toHaveBeenCalled();

    virtualizer.isScrolling = false;
    // TanStack forwards the final scroll offset when scrolling settles.
    const unsubscribe = viewport.observeScrollOffset(virtualizer, () => {});
    fireEvent.scroll(scroll);
    vi.advanceTimersByTime(200);

    expect(clearIdleMeasurements).toHaveBeenCalledTimes(1);
    expect(measureRow).toHaveBeenCalledTimes(1);
    detach();
    unsubscribe?.();
});

it('preserves the reading anchor while printing and restores its offset on return', () => {
    const { viewport, scroll, row, virtualizer, attach } = createTranscriptViewport();
    const detachScreen = attach();
    fireEvent.wheel(scroll);
    scroll.scrollTop = 400;
    fireEvent.scroll(scroll);
    expect(viewport.retainedAnchor).toBe('3');
    detachScreen();

    const detachPrint = attach(true);
    scroll.scrollTop = 300;
    vi.mocked(row.getBoundingClientRect).mockReturnValue(new DOMRect(0, 15, 700, 80));
    fireEvent.scroll(scroll);
    detachPrint();

    const scrollToOffset = vi.spyOn(virtualizer, 'scrollToOffset');
    const detachRestoredScreen = attach();
    expect(scrollToOffset).toHaveBeenCalledWith(325, { behavior: 'instant' });
    detachRestoredScreen();
});

it('rebuilds cached heights when typography changes at the same column width', () => {
    const { attach, resize, clearIdleMeasurements, measureRow } = createTranscriptViewport();
    const sample = document.createElement('span');
    const sampleRect = vi.spyOn(sample, 'getBoundingClientRect').mockReturnValue(new DOMRect(0, 0, 8, 20));
    const detach = attach(false, sample);

    resize([{ target: sample, contentRect: new DOMRect(0, 0, 8, 24) }]);
    vi.advanceTimersByTime(200);

    expect(clearIdleMeasurements).toHaveBeenCalledTimes(1);
    expect(measureRow).toHaveBeenCalledTimes(1);
    expect(sampleRect).toHaveBeenCalledTimes(1);
    detach();
});

it('disconnects the resize observer and ignores input after detaching', () => {
    const { viewport, scroll, virtualizer, attach, disconnect } = createTranscriptViewport();
    const detach = attach();
    const scrollToEnd = vi.spyOn(virtualizer, 'scrollToEnd');
    detach();

    fireEvent.wheel(scroll);
    fireEvent.keyDown(scroll, { key: 'End' });
    expect(viewport.hasScrollInput()).toBe(false);
    expect(scrollToEnd).not.toHaveBeenCalled();
    expect(disconnect).toHaveBeenCalledTimes(1);
});
