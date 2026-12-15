import type { Virtualizer } from '@tanstack/react-virtual';
import { observeElementOffset } from '@tanstack/react-virtual';

import type { Message, MessageId } from '../../../types';
import type { ReadingAnchor, ReadingPosition } from './virtualMessageChainAnchor';
import { readReadingAnchor, restoreReadingPosition } from './virtualMessageChainAnchor';
import type { NearbyBounds } from './virtualMessageChainScroll';
import { getNearbyOffsets, isFastScrollJump } from './virtualMessageChainScroll';

/* Throttle nearby-row updates and give TanStack a scroll-end timeout when native scrollend is unavailable. */
export const OFFSCREEN_INTERVAL_MS = 50;
/* Treat the reader as following when they are within this many pixels of the bottom. */
export const END_THRESHOLD = 24;
/* Wait for a pause in resize events before discarding and rebuilding the width-dependent height cache. */
const RESIZE_SETTLE_MS = 120;
/* Seed the layout with the default 45rem column at a 16px root font size, until the DOM reports its actual width. */
export const MESSAGE_COLUMN_WIDTH = 720;
/* Associate subsequent scroll events, including inertia, with the latest input for this long. */
const SCROLL_INPUT_WINDOW_MS = 700;
/* Listen for pointer, touch, and wheel intent separately from scroll events caused by layout. Keyboard intent is handled below. */
const SCROLL_INPUT_EVENTS = ['wheel', 'touchstart', 'touchmove', 'pointerdown'] as const;

type MessageVirtualizer = Virtualizer<HTMLDivElement, Element>;
export type MessageLookup = { messages: readonly Message[]; indexes: ReadonlyMap<MessageId, number> };

type ViewportOptions = {
    /** Read the current column when a scroll event arrives before the layout listeners attach. */
    getColumn: () => HTMLDivElement | null;
    /** Resolve rows against the latest message order, even when a listener survives a render. */
    getMessageLookup: () => MessageLookup;
    /** Publish the nearby row range so React can mount rows ahead of scrolling. */
    setOffscreenBounds: (update: (previous: NearbyBounds | undefined) => NearbyBounds) => void;
    /** Show the return-to-latest control while the reader is in history. */
    setShowScrollIndicator: (show: boolean) => void;
    /** Read a mounted row's height and record the column width for its cached measurement. */
    measureRow: (message: Message, row: HTMLElement) => number;
    /** Allow offscreen rows measured at an old width to be staged again after a resize. */
    clearIdleMeasurements: () => void;
};

type AttachOptions = {
    /** Receive scroll and keyboard input from this attachment's scroll container. */
    scroll: HTMLDivElement;
    /** Read message geometry and watch focus inside this attachment's column. */
    column: HTMLDivElement;
    /** Observe text metrics even if a font change leaves the column width unchanged. */
    layoutSample?: HTMLElement;
    /** Apply anchor corrections and rebuild measured heights for the active transcript. */
    virtualizer: MessageVirtualizer;
    /** Start tracking reading position once the initial scroll to the end has settled. */
    isPositioned: boolean;
    /** Carry the reader's position from an already-open full transcript into the first virtual layout. */
    initialAnchor?: ReadingAnchor;
    /** Suspend screen anchoring while all rows are mounted for print. */
    isPrinting: boolean;
};

const distanceFromEnd = (scroll: HTMLDivElement) => scroll.scrollHeight - scroll.clientHeight - scroll.scrollTop;

/**
 * Keep the reader on the same message as estimates become real heights, or follow the end while a reply grows.
 * Scroll and resize share one anchor because a fast scroll can defer resize correction until it settles.
 */
export function createVirtualMessageViewport({
    getColumn,
    getMessageLookup,
    setOffscreenBounds,
    setShowScrollIndicator,
    measureRow,
    clearIdleMeasurements,
}: ViewportOptions) {
    let columnWidth = MESSAGE_COLUMN_WIDTH;
    let position: ReadingPosition = { kind: 'following' };
    // Range extraction keeps the reading anchor mounted even while its old offset changes during a resize.
    let retainedAnchor: MessageId | undefined;
    let focusedMessage: MessageId | undefined;
    let scrollSeekRows: Set<MessageId> | null = null;
    // A scroll event alone cannot distinguish user input from a browser adjustment during layout.
    let scrollInputUntil = 0;
    let seekStartedForInput = false;
    let canSeek = false;
    let wasPrinting = false;
    let hasRestoredInitialAnchor = false;
    let restoreAfterLayout: (() => void) | undefined;
    let restoreResizeAfterScroll: (() => void) | undefined;

    /** Mount nearby rows ahead of scrolling so the reader seldom lands on estimates. */
    const updateOffscreenBounds = (instance: MessageVirtualizer, offset: number, releasedSeek = false) => {
        const height = instance.scrollRect?.height;
        if (!height) return;
        const offsets = getNearbyOffsets(offset, height);
        const start = instance.getVirtualItemForOffset(offsets.start)?.index;
        const end = instance.getVirtualItemForOffset(offsets.end)?.index;
        if (start === undefined || end === undefined) return;
        setOffscreenBounds((previous) =>
            !releasedSeek && previous?.start === start && previous.end === end ? previous : { start, end }
        );
    };

    /** Keep visible rows responsive to every scroll offset while limiting how often offscreen rows remount. */
    const observeScrollOffset: typeof observeElementOffset<HTMLDivElement> = (instance, notify) => {
        let lastOffset = instance.scrollElement?.scrollTop ?? 0;
        let lastOffscreenUpdate = -Infinity;
        let offscreenTimer = 0;

        /** Resolve any deferred resize before replacing the nearby range at the new offset. */
        const refreshOffscreen = () => {
            offscreenTimer = 0;
            lastOffscreenUpdate = performance.now();
            const releasedSeek = !instance.isScrolling && scrollSeekRows !== null;
            if (!instance.isScrolling) {
                // Resume deferred resize work before choosing the settled window.
                scrollSeekRows = null;
                restoreResizeAfterScroll?.();
            }
            updateOffscreenBounds(instance, lastOffset, releasedSeek);
        };

        /** Coalesce nearby-range updates into a single timer while the reader scrolls. */
        const scheduleOffscreenUpdate = (time: number) => {
            if (offscreenTimer) return;
            const remaining = OFFSCREEN_INTERVAL_MS - (time - lastOffscreenUpdate);
            if (remaining <= 0) refreshOffscreen();
            else offscreenTimer = window.setTimeout(refreshOffscreen, Math.ceil(remaining));
        };

        const unsubscribe = observeElementOffset(instance, (offset, isScrolling) => {
            const time = performance.now();
            const distance = Math.abs(offset - lastOffset);
            lastOffset = offset;

            const previousRange = instance.range;
            const seekRows = scrollSeekRows;
            if (seekRows) {
                if (previousRange) {
                    for (let index = previousRange.startIndex; index <= previousRange.endIndex; index++) {
                        const message = getMessageLookup().messages[index];
                        if (message) seekRows.add(message.id);
                    }
                }
            } else if (
                isScrolling &&
                canSeek &&
                time <= scrollInputUntil &&
                !seekStartedForInput &&
                isFastScrollJump(distance)
            ) {
                // Keep already-rendered content stable while newly encountered offscreen rows use placeholders.
                const realRows = getColumn()?.querySelectorAll<HTMLElement>(
                    ':scope > [data-index]:not([data-scroll-placeholder])'
                );
                scrollSeekRows = new Set(
                    [...(realRows ?? [])].flatMap((row) => {
                        const message = getMessageLookup().messages[Number(row.dataset.index)];
                        return message ? [message.id] : [];
                    })
                );
                seekStartedForInput = true;
            }

            // TanStack updates the visible range synchronously, even when the nearby window is throttled.
            notify(offset, isScrolling);
            scheduleOffscreenUpdate(time);
        });

        return () => {
            unsubscribe?.();
            clearTimeout(offscreenTimer);
        };
    };

    /** Exit history reading mode and follow the bottom of the transcript again. */
    const scrollToLatest = (virtualizer: MessageVirtualizer) => {
        scrollInputUntil = 0;
        scrollSeekRows = null;
        position = { kind: 'following' };
        retainedAnchor = undefined;
        virtualizer.scrollToEnd({ behavior: 'instant' });
        setShowScrollIndicator(false);
    };

    /** Observe one layout session and dispose its listeners and pending frame when the session ends. */
    const attach = ({
        scroll,
        column,
        layoutSample,
        virtualizer,
        isPositioned,
        isPrinting,
        initialAnchor,
    }: AttachOptions) => {
        let height = scroll.clientHeight;
        let resizeFrame = 0;
        let resizeUntil = 0;
        let layoutPosition: ReadingPosition | undefined;
        let refreshMeasurements = false;
        let resizeDuringScroll = false;
        const isReturningFromPrint = wasPrinting && !isPrinting;
        wasPrinting = isPrinting;
        columnWidth = column.clientWidth;
        let textSize = layoutSample?.getBoundingClientRect();

        /** Save a message-relative offset because layout changes can move the same message to a different scroll offset. */
        const rememberPosition = () => {
            if (
                !isPositioned ||
                isPrinting ||
                layoutPosition ||
                columnWidth !== column.clientWidth ||
                height !== scroll.clientHeight
            ) {
                return;
            }
            const isAtEnd = distanceFromEnd(scroll) <= END_THRESHOLD;
            // A layout-induced scroll must not take a reader out of follow mode.
            if (!isAtEnd && position.kind === 'following' && performance.now() > scrollInputUntil) {
                return;
            }
            setShowScrollIndicator(!isAtEnd);
            if (isAtEnd) {
                position = { kind: 'following' };
                retainedAnchor = undefined;
                return;
            }

            const anchor = readReadingAnchor(column, getMessageLookup().messages, scroll.getBoundingClientRect().top);
            if (anchor) {
                position = anchor;
                retainedAnchor = anchor.id;
            }
        };

        /** Restore the saved anchor after the changed sizes reach the DOM. */
        const correctPosition = () => {
            if (!layoutPosition) return;
            restoreReadingPosition({
                position: layoutPosition,
                scroll,
                column,
                indexes: getMessageLookup().indexes,
                virtualizer,
            });
        };

        /** Release the temporary resize anchor so normal scroll events can update the reading position again. */
        const finishResize = () => {
            cancelAnimationFrame(resizeFrame);
            resizeFrame = 0;
            layoutPosition = undefined;
        };

        /** Drop measurements at the old width or text size, then reseed from the mounted rows. */
        const remeasureWindow = () => {
            const rows = [
                ...column.querySelectorAll<HTMLElement>(':scope > [data-index]:not([data-scroll-placeholder])'),
            ];
            const measurements = rows.flatMap((row) => {
                const index = Number(row.dataset.index);
                const message = getMessageLookup().messages[index];
                return message ? [{ index, height: measureRow(message, row) }] : [];
            });
            const shouldAdjust = virtualizer.shouldAdjustScrollPositionOnItemSizeChange;
            // The saved reading anchor owns this correction while the cache is rebuilt.
            virtualizer.shouldAdjustScrollPositionOnItemSizeChange = () => false;
            virtualizer.measure();
            clearIdleMeasurements();
            virtualizer.getTotalSize();
            for (const { index, height } of measurements) virtualizer.resizeItem(index, height);
            virtualizer.shouldAdjustScrollPositionOnItemSizeChange = shouldAdjust;
        };

        /** Restore the anchor frame by frame and wait for scrolling to stop before rebuilding the height cache. */
        const adjustAfterResize = (time: number) => {
            correctPosition();
            if (time >= resizeUntil && refreshMeasurements) {
                if (virtualizer.isScrolling || scrollSeekRows) {
                    resizeFrame = requestAnimationFrame(adjustAfterResize);
                    return;
                }
                if (!layoutPosition) {
                    rememberPosition();
                    layoutPosition = position;
                }
                refreshMeasurements = false;
                remeasureWindow();
                resizeUntil = time + 32;
            }
            if (time < resizeUntil) {
                resizeFrame = requestAnimationFrame(adjustAfterResize);
            } else {
                finishResize();
                rememberPosition();
            }
        };

        /** Reuse one anchor throughout a resize so intermediate layouts don't overwrite the reader's position. */
        const scheduleRestore = () => {
            layoutPosition ??= position;
            resizeUntil = performance.now() + RESIZE_SETTLE_MS;
            correctPosition();
            if (!resizeFrame) resizeFrame = requestAnimationFrame(adjustAfterResize);
        };

        /** Let fresh user input take over from resize correction while keeping any pending cache rebuild. */
        const trackScrollInput = () => {
            scrollInputUntil = performance.now() + SCROLL_INPUT_WINDOW_MS;
            seekStartedForInput = false;
            if (refreshMeasurements) layoutPosition = undefined;
            else finishResize();
        };

        // Defer resize correction until the scroll observer reports the final position.
        restoreResizeAfterScroll = () => {
            if (!resizeDuringScroll) return;
            resizeDuringScroll = false;
            rememberPosition();
            scheduleRestore();
        };

        /** Keep the focused message in the mounted range even if it leaves the nearby window. */
        const handleFocusIn = (event: FocusEvent) => {
            const row = event.target instanceof Element && event.target.closest<HTMLElement>('[data-index]');
            if (row) focusedMessage = getMessageLookup().messages[Number(row.dataset.index)]?.id;
        };

        /** Release the retained message when focus leaves the column. */
        const handleFocusOut = (event: FocusEvent) => {
            if (!(event.relatedTarget instanceof Element) || !column.contains(event.relatedTarget)) {
                focusedMessage = undefined;
            }
        };

        /** Recognize transcript navigation without taking native editing keys from inputs. */
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.target instanceof Element && event.target.closest('input, textarea, [contenteditable=true]')) {
                return;
            }
            if (event.key === 'End' && !event.shiftKey && !event.altKey) {
                event.preventDefault();
                scrollToLatest(virtualizer);
            } else if (['Home', 'PageUp', 'PageDown', 'ArrowUp', 'ArrowDown', ' '].includes(event.key)) {
                trackScrollInput();
            }
        };

        restoreAfterLayout = correctPosition;
        const observer = new ResizeObserver((entries) => {
            if (
                isPositioned &&
                !isPrinting &&
                position.kind === 'following' &&
                performance.now() > scrollInputUntil &&
                distanceFromEnd(scroll) > 2
            ) {
                scroll.scrollTop = scroll.scrollHeight - scroll.clientHeight;
            }
            const width = column.clientWidth;
            const viewportHeight = scroll.clientHeight;
            const nextTextSize = entries.find(({ target }) => target === layoutSample)?.contentRect ?? textSize;
            const textSizeChanged =
                textSize?.width !== nextTextSize?.width || textSize?.height !== nextTextSize?.height;
            textSize = nextTextSize;
            if (width === columnWidth && height === viewportHeight && !textSizeChanged) return;
            // Composer growth changes viewport height without changing how existing message text wraps.
            refreshMeasurements ||= width !== columnWidth || textSizeChanged;
            columnWidth = width;
            height = viewportHeight;
            if (isPositioned && !isPrinting) {
                if (virtualizer.isScrolling || scrollSeekRows) resizeDuringScroll = true;
                else scheduleRestore();
            }
            updateOffscreenBounds(virtualizer, scroll.scrollTop);
        });

        if (isPositioned) updateOffscreenBounds(virtualizer, scroll.scrollTop);
        observer.observe(scroll);
        observer.observe(column);
        if (layoutSample) observer.observe(layoutSample);
        scroll.addEventListener('scroll', rememberPosition, { passive: true });
        for (const event of SCROLL_INPUT_EVENTS) scroll.addEventListener(event, trackScrollInput, { passive: true });
        scroll.addEventListener('keydown', handleKeyDown);
        column.addEventListener('focusin', handleFocusIn);
        column.addEventListener('focusout', handleFocusOut);
        if (isPositioned && initialAnchor && !hasRestoredInitialAnchor) {
            hasRestoredInitialAnchor = true;
            position = initialAnchor;
            retainedAnchor = initialAnchor.id;
            // Keep the anchor until the first batch of real heights replaces the initial estimates.
            scheduleRestore();
            setShowScrollIndicator(distanceFromEnd(scroll) > END_THRESHOLD);
        } else if (isReturningFromPrint && isPositioned) {
            scheduleRestore();
        } else {
            rememberPosition();
        }

        return () => {
            finishResize();
            observer.disconnect();
            restoreAfterLayout = undefined;
            restoreResizeAfterScroll = undefined;
            scroll.removeEventListener('scroll', rememberPosition);
            for (const event of SCROLL_INPUT_EVENTS) scroll.removeEventListener(event, trackScrollInput);
            scroll.removeEventListener('keydown', handleKeyDown);
            column.removeEventListener('focusin', handleFocusIn);
            column.removeEventListener('focusout', handleFocusOut);
        };
    };

    return {
        attach,
        observeScrollOffset,
        scrollToLatest,
        /** Retain the reading row while a height change is moving its virtual offset. */
        get retainedAnchor() {
            return retainedAnchor;
        },
        /** Retain the focused row so an active editor does not unmount during scrolling. */
        get focusedMessage() {
            return focusedMessage;
        },
        /** Identify rows whose rendered content must stay mounted until the fast scroll settles. */
        get scrollSeekRows() {
            return scrollSeekRows;
        },
        /** Suppress fast-scroll placeholders until opening finishes or print mode exits. */
        setSeekEnabled(enabled: boolean) {
            canSeek = enabled;
        },
        /** Distinguish recent user intent from a scroll event caused by layout. */
        hasScrollInput() {
            return performance.now() <= scrollInputUntil;
        },
        /** Reject staged measurements after the observed column width changes or a fast scroll starts. */
        isScrollStable(width: number) {
            return !scrollSeekRows && width === columnWidth;
        },
        /** Reapply the active anchor before paint if a React commit replaced an estimated row. */
        restoreAfterLayout() {
            restoreAfterLayout?.();
        },
        /** Drop mounted-row retention when virtualization shuts down. */
        clearRetainedMessages() {
            retainedAnchor = undefined;
            focusedMessage = undefined;
        },
    };
}
