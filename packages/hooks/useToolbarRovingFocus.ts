import { useCallback, useEffect, useRef, useState } from 'react';
import type { FocusEvent, KeyboardEvent } from 'react';

type ToolbarOrientation = 'horizontal' | 'vertical' | 'both';

interface UseToolbarRovingFocusOptions {
    /**
     * Which arrow keys move focus between items. Defaults to horizontal,
     * matching a left-to-right control bar.
     */
    orientation?: ToolbarOrientation;
    /**
     * The elements that take part in the roving focus. Defaults to the enabled buttons.
     */
    itemSelector?: string;
}

const belongsToToolbar = (toolbar: HTMLElement, el: HTMLElement) => {
    const container = el.closest('[role="toolbar"], [role="dialog"]');
    return !container || container === toolbar || !toolbar.contains(container);
};

/**
 * Returns the toolbar's own currently visible items (enabled buttons by default) (not those of a dialog
 * or toolbar nested in it), in DOM order.
 * Visibility is checked via `offsetParent` so controls hidden through responsive
 * CSS (e.g. `hidden lg:flex`) are excluded from the roving order.
 */
const getFocusableItems = (toolbar: HTMLElement, itemSelector: string): HTMLElement[] =>
    Array.from(toolbar.querySelectorAll<HTMLElement>(itemSelector)).filter(
        (el) => el.offsetParent !== null && belongsToToolbar(toolbar, el)
    );

/**
 * Implements the WAI-ARIA Authoring Practices toolbar keyboard pattern:
 * https://www.w3.org/WAI/ARIA/apg/patterns/toolbar/
 *
 * The toolbar is a single tab stop (roving `tabindex`): Tab moves focus into and
 * out of the whole cluster, while Arrow/Home/End move focus between controls.
 * Tab stops are scanned from the DOM, so heterogeneous child buttons work without
 * each having to opt in via a prop.
 */
export const useToolbarRovingFocus = <T extends HTMLElement = HTMLDivElement>({
    orientation = 'horizontal',
    itemSelector = 'button:not([disabled])',
}: UseToolbarRovingFocusOptions = {}) => {
    const [toolbarElement, setToolbarElement] = useState<T | null>(null);
    const focusedItemRef = useRef<{ item: HTMLElement; index: number } | null>(null);

    // Keep exactly one visible item in the tab order (tabIndex 0); the rest are -1.
    const syncTabStops = useCallback(
        (preferredActive?: HTMLElement) => {
            if (!toolbarElement) {
                return;
            }

            const items = getFocusableItems(toolbarElement, itemSelector);
            if (!items.length) {
                return;
            }

            const active =
                (preferredActive && items.includes(preferredActive) && preferredActive) ||
                items.find((item) => item.getAttribute('tabindex') === '0') ||
                items[0];

            items.forEach((item) => {
                item.tabIndex = item === active ? 0 : -1;
            });
        },
        [toolbarElement, itemSelector]
    );

    // Re-sync after every render: this component re-renders on the breakpoint and
    // state changes that add/remove/hide controls, so this keeps a valid tab stop
    // even when visibility flips through CSS media queries (no DOM mutation).
    useEffect(() => {
        syncTabStops();
    });

    // Items can mount, unmount or be disabled by children that re-render on their own.
    useEffect(() => {
        if (!toolbarElement) {
            return;
        }

        // When the focused item is removed, move focus to the item that took its place instead of the body.
        const trackFocusedItem = () => {
            const focused = focusedItemRef.current;
            if (!focused) {
                return;
            }
            const items = getFocusableItems(toolbarElement, itemSelector);
            if (focused.item.isConnected) {
                const index = items.indexOf(focused.item);
                if (index !== -1) {
                    focused.index = index;
                }
                return;
            }
            focusedItemRef.current = null;
            if (document.activeElement === document.body) {
                items[Math.min(focused.index, items.length - 1)]?.focus();
            }
        };

        const observer = new MutationObserver(() => {
            syncTabStops();
            trackFocusedItem();
        });
        observer.observe(toolbarElement, {
            childList: true,
            subtree: true,
            attributeFilter: ['disabled'],
        });
        return () => {
            observer.disconnect();
            focusedItemRef.current = null;
        };
    }, [toolbarElement, itemSelector, syncTabStops]);

    const handleFocus = useCallback(
        (event: FocusEvent<T>) => {
            const target = event.target as HTMLElement;
            if (target.matches(itemSelector)) {
                syncTabStops(target);
                focusedItemRef.current = {
                    item: target,
                    index: getFocusableItems(event.currentTarget, itemSelector).indexOf(target),
                };
            }
        },
        [itemSelector, syncTabStops]
    );

    const handleBlur = useCallback((event: FocusEvent<T>) => {
        const leftForElsewhere = !event.currentTarget.contains(event.relatedTarget as Node | null);
        if (leftForElsewhere && (event.target as HTMLElement).isConnected) {
            focusedItemRef.current = null;
        }
    }, []);

    const handleKeyDown = useCallback(
        (event: KeyboardEvent<T>) => {
            const { key } = event;

            const horizontal = orientation === 'horizontal' || orientation === 'both';
            const vertical = orientation === 'vertical' || orientation === 'both';

            const isNext = (horizontal && key === 'ArrowRight') || (vertical && key === 'ArrowDown');
            const isPrev = (horizontal && key === 'ArrowLeft') || (vertical && key === 'ArrowUp');
            const isFirst = key === 'Home';
            const isLast = key === 'End';

            if (!isNext && !isPrev && !isFirst && !isLast) {
                return;
            }

            const items = getFocusableItems(event.currentTarget, itemSelector);
            if (!items.length) {
                return;
            }

            const currentIndex = items.indexOf(document.activeElement as HTMLElement);
            if (currentIndex === -1) {
                return;
            }

            event.preventDefault();

            let nextIndex: number;
            if (isFirst) {
                nextIndex = 0;
            } else if (isLast) {
                nextIndex = items.length - 1;
            } else if (isNext) {
                nextIndex = (currentIndex + 1) % items.length;
            } else {
                nextIndex = (currentIndex - 1 + items.length) % items.length;
            }

            const nextItem = items[nextIndex];
            syncTabStops(nextItem);
            nextItem.focus();
        },
        [itemSelector, orientation, syncTabStops]
    );

    return {
        toolbarProps: {
            ref: setToolbarElement,
            onKeyDown: handleKeyDown,
            onFocus: handleFocus,
            onBlur: handleBlur,
        },
    };
};
