import { type RefObject, useCallback, useEffect, useState } from 'react';

/**
 * Whether a scroll area has more content below what it shows, to draw a shadow at its bottom edge: without it, a
 * list that ends exactly at a row boundary looks complete. `contentSize` is the list's height, which changes as items
 * load or the virtual list measures them: a change only checks again, the listeners stay.
 */
export const useHasMoreBelow = (scrollRef: RefObject<HTMLElement | null>, contentSize: number) => {
    const [hasMoreBelow, setHasMoreBelow] = useState(false);

    const update = useCallback(() => {
        const element = scrollRef.current;
        if (element) {
            // One pixel of slack: zoom levels can leave a fraction between the scroll position and the end.
            setHasMoreBelow(element.scrollHeight - element.scrollTop - element.clientHeight > 1);
        }
    }, [scrollRef]);

    useEffect(() => {
        const element = scrollRef.current;
        if (!element) {
            return;
        }
        element.addEventListener('scroll', update, { passive: true });
        const observer = new ResizeObserver(update);
        observer.observe(element);
        return () => {
            element.removeEventListener('scroll', update);
            observer.disconnect();
        };
    }, [scrollRef, update]);

    useEffect(() => {
        update();
    }, [contentSize, update]);

    return hasMoreBelow;
};
