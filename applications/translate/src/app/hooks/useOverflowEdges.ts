import type { RefObject } from 'react';
import { useEffect, useState } from 'react';

export interface OverflowEdges {
    /** Content is hidden before the start of the element: it was scrolled */
    start: boolean;
    /** Content is hidden after its end */
    end: boolean;
}

/**
 * Which ends of an element that scrolls have content beyond them, as it is resized, scrolled or rendered again: its
 * left and right (`inline`), or its top and bottom (`block`). In a right-to-left page the inline start is on the right,
 * and scrollLeft runs from 0 to negative values.
 */
export const useOverflowEdges = (
    ref: RefObject<HTMLElement | null>,
    axis: 'inline' | 'block' = 'inline'
): OverflowEdges => {
    const [edges, setEdges] = useState<OverflowEdges>({ start: false, end: false });

    const update = () => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const isInline = axis === 'inline';
        const scrolled = Math.abs(isInline ? element.scrollLeft : element.scrollTop);
        const hidden = isInline
            ? element.scrollWidth - element.clientWidth
            : element.scrollHeight - element.clientHeight;
        const next = { start: scrolled > 1, end: hidden - scrolled > 1 };
        setEdges((previous) => (previous.start === next.start && previous.end === next.end ? previous : next));
    };

    // Its content can change with any render: the names of its items, or which items there are.
    useEffect(update);

    useEffect(() => {
        const element = ref.current;
        if (!element) {
            return;
        }
        const observer = new ResizeObserver(update);
        observer.observe(element);
        element.addEventListener('scroll', update, { passive: true });
        return () => {
            observer.disconnect();
            element.removeEventListener('scroll', update);
        };
    }, [ref, axis]);

    return edges;
};
