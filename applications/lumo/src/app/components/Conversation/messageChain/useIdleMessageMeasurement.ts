import type { RefObject } from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';

import type { Virtualizer } from '@tanstack/react-virtual';

import type { Message } from '../../../types';
import { isAwaitingDecryption } from './message/DecryptingMessage/DecryptingMessage';
import { MEASUREMENT_VIEWPORTS, OFFSCREEN_VIEWPORTS } from './virtualMessageChainScroll';

type Options = {
    enabled: boolean;
    messages: readonly Message[];
    scrollRef: RefObject<HTMLDivElement | null>;
    columnRef: RefObject<HTMLDivElement | null>;
    virtualizer: Virtualizer<HTMLDivElement, Element>;
    isScrollStable: (width: number) => boolean;
    hasMeasurement: (message: Message) => boolean;
    applyMeasurement: (message: Message, row: HTMLDivElement) => void;
};

/**
 * Measure upcoming rows so their placeholders reserve realistic space before the reader reaches them.
 * Stage one row at a time while idle to keep that work off the scrolling path. Discard its result if
 * the reader scrolls or the transcript resizes before layout finishes.
 */
export function useIdleMessageMeasurement({
    enabled,
    messages,
    scrollRef,
    columnRef,
    virtualizer,
    isScrollStable,
    hasMeasurement,
    applyMeasurement,
}: Options) {
    const [messageToMeasure, setMessageToMeasure] = useState<Message>();
    const measurementRef = useRef<HTMLDivElement | null>(null);

    /** Hide the staged row's controls from keyboard navigation. */
    const setMeasurementElement = useCallback((element: HTMLDivElement | null) => {
        if (element) element.inert = true;
        measurementRef.current = element;
    }, []);

    // Each commit cancels stale work and captures the current viewport for the next attempt.
    useEffect(() => {
        const scroll = scrollRef.current;
        const column = columnRef.current;
        if (!enabled || !scroll || !column) {
            if (messageToMeasure) setMessageToMeasure(undefined);
            return;
        }

        const width = column.clientWidth;
        const offset = scroll.scrollTop;
        const height = scroll.clientHeight;
        // A pending browser scroll can move the window before TanStack receives the offset. Wait for both to agree.
        const canMeasure = () =>
            !virtualizer.isScrolling &&
            isScrollStable(width) &&
            Math.abs((virtualizer.scrollOffset ?? 0) - scroll.scrollTop) <= 1 &&
            scroll.scrollTop === offset &&
            scroll.clientHeight === height &&
            column.clientWidth === width;

        if (messageToMeasure) {
            // Let the staged content lay out between frames. Recheck the viewport before committing its height.
            let frame = requestAnimationFrame(() => {
                frame = requestAnimationFrame(() => {
                    const row = measurementRef.current;
                    if (row && canMeasure()) applyMeasurement(messageToMeasure, row);
                    setMessageToMeasure(undefined);
                });
            });
            return () => cancelAnimationFrame(frame);
        }

        if (!canMeasure() || height <= 0) return;

        const idle = requestIdleCallback(() => {
            // A callback queued on an earlier idle frame may run after the reader starts moving again.
            if (!canMeasure()) return;
            const mounted = new Set(virtualizer.getVirtualIndexes());
            const start = virtualizer.getVirtualItemForOffset(Math.max(0, offset - height * MEASUREMENT_VIEWPORTS));
            const end = virtualizer.getVirtualItemForOffset(offset + height * (MEASUREMENT_VIEWPORTS + 1));
            if (!start || !end) return;

            // Prefer the next likely target. Skip rows with live measurements or whose real content is still pending.
            let nearest: Message | undefined;
            let nearestDistance = Infinity;
            for (let index = start.index; index <= end.index; index++) {
                const message = messages[index];
                const item = virtualizer.measurementsCache[index];
                if (
                    !message ||
                    !item ||
                    mounted.has(index) ||
                    virtualizer.itemSizeCache.has(item.key) ||
                    hasMeasurement(message) ||
                    message.placeholder ||
                    isAwaitingDecryption(message)
                ) {
                    continue;
                }
                const distance = Math.max(offset - item.end, item.start - (offset + height));
                if (distance >= height * OFFSCREEN_VIEWPORTS && distance < nearestDistance) {
                    nearest = message;
                    nearestDistance = distance;
                }
            }
            if (nearest) setMessageToMeasure(nearest);
        });
        return () => cancelIdleCallback(idle);
    });

    return { messageToMeasure, setMeasurementElement };
}
