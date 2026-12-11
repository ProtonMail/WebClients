import { useCallback, useEffect, useRef } from 'react';

interface UseItemVisibilityOptions {
    onItemRender?: (uid: string) => void;
    threshold?: number;
    rootMargin?: string;
}

export const useItemVisibility = ({ onItemRender, threshold = 0.1, rootMargin = '50px' }: UseItemVisibilityOptions) => {
    const observerRef = useRef<IntersectionObserver | null>(null);
    const observedItemsRef = useRef<Set<string>>(new Set());
    // The observer is built once: a callback that changes on every render (a parent's inline function) must not
    // rebuild it, or rows observed by the old one fire with a stale callback.
    const onItemRenderRef = useRef(onItemRender);
    useEffect(() => {
        onItemRenderRef.current = onItemRender;
    });
    const hasOnItemRender = Boolean(onItemRender);

    useEffect(() => {
        if (!hasOnItemRender) {
            return;
        }

        observerRef.current = new IntersectionObserver(
            (entries) => {
                entries.forEach((entry) => {
                    if (entry.isIntersecting) {
                        const itemUid = entry.target.getAttribute('data-drive-explorer-item-uid');

                        if (itemUid && !observedItemsRef.current.has(itemUid)) {
                            onItemRenderRef.current?.(itemUid);
                            observedItemsRef.current.add(itemUid);
                        }
                    }
                });
            },
            {
                threshold,
                rootMargin,
            }
        );

        return () => {
            if (observerRef.current) {
                observerRef.current.disconnect();
            }
        };
    }, [hasOnItemRender, threshold, rootMargin]);

    const observeElement = useCallback((element: HTMLElement | null, uid: string) => {
        if (!element || !observerRef.current) {
            return;
        }

        element.setAttribute('data-drive-explorer-item-uid', uid);

        observerRef.current.observe(element);
    }, []);

    return {
        observeElement,
    };
};
