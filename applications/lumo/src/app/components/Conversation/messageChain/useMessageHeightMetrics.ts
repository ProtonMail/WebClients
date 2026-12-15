import { useLayoutEffect, useRef, useState } from 'react';

import type { MessageHeightMetrics } from './estimateMessageHeight';

/* Publish after resizing pauses, before the viewport rebuilds its height cache. */
const ESTIMATE_RESIZE_IDLE_MS = 80;

export type MessageHeightLayout = {
    metrics: MessageHeightMetrics;
    sample?: HTMLElement;
};

/**
 * Measure a single hidden line of message text so estimates follow the actual column and font,
 * including narrow screens, text scaling, and font loads. No row needs layout to get its estimate.
 */
export function useMessageHeightMetrics(enabled: boolean) {
    const sampleRef = useRef<HTMLSpanElement>(null);
    const [layout, setLayout] = useState<MessageHeightLayout>();

    useLayoutEffect(() => {
        const sample = sampleRef.current;
        const column = sample?.parentElement;
        if (!enabled || !sample || !column) return;

        let textSize = sample.getBoundingClientRect();
        let availableWidth = column.clientWidth;
        let timeout: ReturnType<typeof setTimeout> | undefined;
        let previous: MessageHeightMetrics | undefined;

        /** Publish only changes that would change the estimator's wrap or line height. */
        const updateLayout = () => {
            const { width: characterWidth, height: lineHeight } = textSize;
            if (!characterWidth || !lineHeight || !availableWidth) return;

            const charactersPerLine = Math.max(1, Math.floor(availableWidth / characterWidth));
            if (previous?.lineHeight === lineHeight && previous.charactersPerLine === charactersPerLine) return;
            previous = { lineHeight, charactersPerLine };
            setLayout({ metrics: previous, sample });
        };

        updateLayout();
        const observer = new ResizeObserver((entries) => {
            for (const { target, contentRect } of entries) {
                if (target === sample) textSize = contentRect;
                else availableWidth = Math.round(contentRect.width);
            }
            clearTimeout(timeout);
            if (previous) timeout = setTimeout(updateLayout, ESTIMATE_RESIZE_IDLE_MS);
            else updateLayout();
        });
        observer.observe(column);
        observer.observe(sample);
        return () => {
            clearTimeout(timeout);
            observer.disconnect();
        };
    }, [enabled]);

    return { sampleRef, layout };
}
