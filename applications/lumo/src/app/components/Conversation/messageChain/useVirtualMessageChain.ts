import type { RefObject } from 'react';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

import type { Range } from '@tanstack/react-virtual';
import { useVirtualizer } from '@tanstack/react-virtual';

import { getPendingNativeEdit } from '../../../remote/nativeEditStore';
import type { Message, MessageId } from '../../../types';
import { estimateMessageHeight } from './estimateMessageHeight';
import { useIdleMessageMeasurement } from './useIdleMessageMeasurement';
import type { MessageHeightLayout } from './useMessageHeightMetrics';
import type { ReadingPosition } from './virtualMessageChainAnchor';
import type { NearbyBounds } from './virtualMessageChainScroll';
import { getMountedMessageIndexes, shouldAdjustForRowResize } from './virtualMessageChainScroll';
import type { MessageLookup } from './virtualMessageChainViewport';
import {
    END_THRESHOLD,
    MESSAGE_COLUMN_WIDTH,
    OFFSCREEN_INTERVAL_MS,
    createVirtualMessageViewport,
} from './virtualMessageChainViewport';

/* Approximate the viewport height in pixels so the first render can build a range before the scroller is measured. */
const INITIAL_VIEWPORT_HEIGHT = 720;
type MeasuredLayout = { height: number; width: number };

/* Round measured heights to 1/64 of a CSS pixel precision. */
const roundRowHeight = (height: number) => Math.round(height * 64) / 64;

/** Virtualize the transcript and stage nearby message measurements while the reader is idle. */
export function useVirtualMessageChain(
    messages: Message[],
    scrollRef: RefObject<HTMLDivElement | null>,
    initialPosition: ReadingPosition | undefined,
    isGenerating: boolean,
    isPrinting: boolean,
    layout: MessageHeightLayout | undefined
) {
    const enabled = initialPosition !== undefined;
    const initialAnchor = initialPosition?.kind === 'reading' ? initialPosition : undefined;
    const [isPositioned, setIsPositioned] = useState(false);
    const columnRef = useRef<HTMLDivElement | null>(null);
    // Long-lived event listeners use the current rows and indexes for the same message revision.
    const messageLookup = useRef<MessageLookup>({ messages: [], indexes: new Map() });
    if (messageLookup.current.messages !== messages) {
        messageLookup.current = { messages, indexes: new Map(messages.map((message, index) => [message.id, index])) };
    }

    const [showScrollIndicator, setShowScrollIndicator] = useState(false);
    const [offscreenBounds, setOffscreenBounds] = useState<NearbyBounds>();
    const metrics = layout?.metrics;
    const layoutSample = layout?.sample;
    const reservations = useRef({ metrics, heights: new Map<MessageId, number>() });
    if (reservations.current.metrics !== metrics) {
        reservations.current = { metrics, heights: new Map() };
    }
    const reservedHeights = reservations.current.heights;
    // Track idle attempts separately because a height equal to the estimate may never enter TanStack's cache.
    const measuredMessages = useRef(new WeakSet<Message>());
    const measuredLayouts = useRef(new WeakMap<Message, MeasuredLayout>());

    /** Tie each measurement to the message revision and column width so stale heights are visible in diagnostics. */
    const measureRow = useCallback((message: Message, element: Element, entry?: ResizeObserverEntry) => {
        const bounds = entry?.borderBoxSize?.[0] ?? element.getBoundingClientRect();
        const height = roundRowHeight('blockSize' in bounds ? bounds.blockSize : bounds.height);
        const width = Math.round('inlineSize' in bounds ? bounds.inlineSize : bounds.width);
        measuredLayouts.current.set(message, { height, width });
        return height;
    }, []);

    const [viewport] = useState(() =>
        createVirtualMessageViewport({
            getColumn: () => columnRef.current,
            getMessageLookup: () => messageLookup.current,
            setOffscreenBounds,
            setShowScrollIndicator,
            measureRow,
            clearIdleMeasurements: () => {
                measuredMessages.current = new WeakSet();
            },
        })
    );
    viewport.setSeekEnabled(isPositioned && !isPrinting);

    /** Retain focused editors and the streaming reply even outside the nearby range to preserve their live state. */
    const rangeExtractor = useCallback(
        (range: Range) => {
            if (isPrinting) return Array.from({ length: range.count }, (_, index) => index);

            const editingRows = columnRef.current?.querySelectorAll<HTMLElement>('[data-editing-message]');
            const retainedIds = [
                isPositioned ? undefined : initialAnchor?.id,
                viewport.retainedAnchor,
                viewport.focusedMessage,
                getPendingNativeEdit()?.message.id,
                ...Array.from(editingRows ?? [], (row) => row.dataset.editingMessage),
            ];
            const retainedIndexes = retainedIds.map((id) =>
                id === undefined ? undefined : messageLookup.current.indexes.get(id)
            );
            return getMountedMessageIndexes(range, offscreenBounds, retainedIndexes, isGenerating);
        },
        [initialAnchor, isGenerating, isPositioned, isPrinting, offscreenBounds, viewport]
    );

    const getItemKey = useCallback((index: number) => messages[index].id, [messages]);

    /** Keep reservations stable while bodies arrive at the same column width and text size. */
    const estimateSize = (index: number) => {
        if (!metrics) return 0; // The virtual list is disabled until its typography sample can be measured.
        const message = messages[index];
        const reserved = reservedHeights.get(message.id);
        if (reserved !== undefined) return reserved;

        const estimate = estimateMessageHeight(message, metrics);
        reservedHeights.set(message.id, estimate);
        return estimate;
    };

    /** Seed the first range around the saved message, or around the bottom on a fresh open. */
    const getInitialOffset = () => {
        const anchorIndex = initialAnchor && messageLookup.current.indexes.get(initialAnchor.id);
        let offset = 0;
        for (let index = 0; index < (anchorIndex ?? messages.length); index++) {
            offset += estimateSize(index);
        }
        return Math.max(0, offset - (initialAnchor?.top ?? 0));
    };

    const virtualizer = useVirtualizer({
        enabled,
        count: messages.length,
        getScrollElement: () => scrollRef.current,
        getItemKey,
        estimateSize,
        initialRect: { width: MESSAGE_COLUMN_WIDTH, height: INITIAL_VIEWPORT_HEIGHT },
        initialOffset: getInitialOffset,
        observeElementOffset: viewport.observeScrollOffset,
        isScrollingResetDelay: OFFSCREEN_INTERVAL_MS,
        useScrollendEvent: true,
        rangeExtractor,
        overscan: 0,
        measureElement: (element, entry, instance) =>
            measureRow(messages[instance.indexFromElement(element)], element, entry),
        anchorTo: 'end',
        followOnAppend: true,
        scrollEndThreshold: END_THRESHOLD,
    });

    virtualizer.shouldAdjustScrollPositionOnItemSizeChange = shouldAdjustForRowResize;

    const scrollToLatest = useCallback(() => viewport.scrollToLatest(virtualizer), [viewport, virtualizer]);

    useLayoutEffect(() => {
        if (!enabled || isPositioned || !messages.length) return;
        const scroll = scrollRef.current;
        if (!scroll) return;
        if (initialAnchor) {
            // The viewport restores this anchor before revealing the positioned layout.
            setIsPositioned(true);
            return;
        }

        let frame = 0;
        /** Align the initial layout to the end until it settles or the reader provides scroll input. */
        const alignLatest = () => {
            const maxOffset = Math.max(0, scroll.scrollHeight - scroll.clientHeight);
            // A suppressed message can have zero height and never enter the visible range.
            if (
                viewport.hasScrollInput() ||
                (virtualizer.range !== null && Math.abs(maxOffset - scroll.scrollTop) <= 2)
            ) {
                setIsPositioned(true);
                return;
            }
            if (maxOffset - scroll.scrollTop > 2) {
                scroll.scrollTop = maxOffset;
            }
            frame = requestAnimationFrame(alignLatest);
        };
        alignLatest();
        return () => cancelAnimationFrame(frame);
    }, [enabled, initialAnchor, isPositioned, messages.length, scrollRef, viewport, virtualizer]);

    const wasGenerating = useRef(isGenerating);

    // Starting a new reply returns to the end. Later streaming updates must respect a reader who scrolls away.
    useLayoutEffect(() => {
        if (enabled && isGenerating && !wasGenerating.current) scrollToLatest();
        wasGenerating.current = isGenerating;
    }, [enabled, isGenerating, scrollToLatest]);

    useLayoutEffect(() => {
        const scroll = scrollRef.current;
        const column = columnRef.current;
        if (!enabled || !scroll || !column) return;
        return viewport.attach({ scroll, column, layoutSample, virtualizer, isPositioned, isPrinting, initialAnchor });
    }, [enabled, initialAnchor, isPositioned, isPrinting, layoutSample, scrollRef, viewport, virtualizer]);

    // Reapply the active anchor before painting a commit that replaces an estimated row.
    useLayoutEffect(() => {
        viewport.restoreAfterLayout();
    });

    useEffect(() => {
        if (!enabled) return;
        return viewport.clearRetainedMessages;
    }, [enabled, viewport]);

    const { messageToMeasure, setMeasurementElement } = useIdleMessageMeasurement({
        enabled: enabled && isPositioned && !isGenerating && !isPrinting,
        messages,
        scrollRef,
        columnRef,
        virtualizer,
        isScrollStable: viewport.isScrollStable,
        hasMeasurement: (message) => measuredMessages.current.has(message),
        applyMeasurement: (message, row) => {
            // An edited or replaced message can keep its ID while the staged DOM still holds the old revision.
            const index = messageLookup.current.indexes.get(message.id);
            if (index === undefined || messages[index] !== message) return;
            const size = measureRow(message, row);
            measuredMessages.current.add(message);
            virtualizer.resizeItem(index, size);
        },
    });

    /** Expose the width only while the virtualizer still holds this revision's measured height. */
    const getMeasuredWidth = (message: Message) => {
        const layout = measuredLayouts.current.get(message);
        if (layout && virtualizer.itemSizeCache.get(message.id) === layout.height) return layout.width;
    };
    const renderedDuringSeek = isPrinting ? null : viewport.scrollSeekRows;

    return {
        columnRef,
        isPositioned,
        scrollToLatest,
        showScrollIndicator,
        virtualizer,
        renderedDuringSeek,
        setMeasurementElement,
        messageToMeasure,
        getMeasuredWidth,
    };
}
