import type { MutableRefObject } from 'react';
import { useEffect, useRef, useState } from 'react';

import type { FocusableElement } from 'tabbable';

import { getIsIframe } from '@proton/shared/lib/helpers/browser';

import { isFocusable } from '../helpers/isFocusable';
import { tabbable } from '../helpers/tabbable';

const findParentElement = <T extends Element>(el: Element | null | undefined, cb: (el: Element) => el is T) => {
    let nextEl = el;
    while (nextEl) {
        if (cb(nextEl)) {
            return nextEl;
        }
        nextEl = nextEl.parentElement;
    }
};

const getTargetRootElement = (
    start: Element | null | undefined,
    currentDocument: Document
): HTMLElement | undefined => {
    return findParentElement(start, (el): el is HTMLElement => {
        try {
            return el instanceof (currentDocument.defaultView ?? window).HTMLElement && el.dataset?.focusRoot === '1';
        } catch {
            return false;
        }
    });
};

const createManager = () => {
    const data: any[] = [];
    const remove = (item: any) => {
        const idx = data.indexOf(item);
        if (idx === -1) {
            return;
        }
        data.splice(idx, 1);
    };
    return {
        add: (item: any) => {
            data.push(item);
            return () => {
                remove(item);
            };
        },
        isLast: (item: any) => (data.length ? data[data.length - 1] === item : false),
        remove,
    };
};

const managers = new WeakMap<Document, ReturnType<typeof createManager>>();

const getManager = (currentDocument: Document) => {
    let manager = managers.get(currentDocument);
    if (!manager) {
        manager = createManager();
        managers.set(currentDocument, manager);
    }
    return manager;
};

interface Props {
    rootRef: MutableRefObject<HTMLElement | null>;
    active?: boolean;
    restoreFocus?: boolean;
    preventScroll?: boolean;
    disableRestoreByPointer?: boolean;
    enableInitialFocus?: boolean;
    includeShadowRoots?: boolean;
    allowFocusOutside?: boolean;
    /** The document to trap focus in instead of the global one, such as a picture-in-picture window's. */
    ownerDocument?: Document;
}

export const useFocusTrap = ({
    active = true,
    enableInitialFocus = true,
    restoreFocus = true,
    preventScroll = true,
    disableRestoreByPointer = true,
    includeShadowRoots = false,
    allowFocusOutside = false,
    rootRef,
    ownerDocument,
}: Props) => {
    const [id] = useState({});
    const currentDocument = ownerDocument ?? document;

    const nodeToRestoreRef = useRef<Element | null>(null);
    const prevOpenRef = useRef(false);
    const pendingRef = useRef('');

    const isIframe = getIsIframe();

    useEffect(() => {
        prevOpenRef.current = active;
    }, [active]);

    if (!prevOpenRef.current && active) {
        pendingRef.current = '1';
        nodeToRestoreRef.current = currentDocument.activeElement;
    }

    useEffect(() => {
        if (!active || !rootRef.current) {
            return;
        }

        const manager = getManager(currentDocument);
        manager.add(id);

        const isLastFocusTrap = () => {
            return manager.isLast(id);
        };

        rootRef.current.removeAttribute('data-focus-pending');
        pendingRef.current = '';
        let isMouseDownFocusIn = false;
        let mouseUpTime: number | undefined;
        let keyDownTime: number | undefined;

        const focusElement = (node?: FocusableElement | HTMLElement | null, fallback?: HTMLElement) => {
            if (node === currentDocument.activeElement) {
                return;
            }
            if (!node?.focus) {
                focusElement(fallback);
                return;
            }
            node.focus({ preventScroll: !!preventScroll });
        };

        const initFocus = (rootElement: HTMLElement) => {
            const target = rootElement.querySelector('[data-focus-trap-fallback]');
            if (!target) {
                focusElement(rootElement);
                return;
            }
            focusElement(target as HTMLElement, rootElement);
        };

        const handleFocusIn = (event: FocusEvent) => {
            const { current: rootElement } = rootRef;
            if (!rootElement || !isLastFocusTrap() || !currentDocument.hasFocus()) {
                return;
            }
            const targetRootElement = getTargetRootElement(currentDocument.activeElement, currentDocument);
            // A new focus trap is going to become active, but has not yet triggered its useEffect, abort.
            if (targetRootElement?.dataset?.focusPending) {
                return;
            }
            // Focus is already in this root.
            if (targetRootElement === rootElement) {
                return;
            }
            if (isMouseDownFocusIn) {
                isMouseDownFocusIn = false;
                return;
            }
            event.stopImmediatePropagation();
            initFocus(rootElement);
        };

        const handleKeyDown = (event: KeyboardEvent) => {
            keyDownTime = Date.now();
            if (!isLastFocusTrap() || event.key !== 'Tab' || !rootRef.current) {
                return;
            }
            const { current: rootElement } = rootRef;
            const tabbableElements = tabbable(rootElement, {
                includeContainer: false,
                getShadowRoot: includeShadowRoots,
            });
            if (tabbableElements.length === 0) {
                focusElement(rootElement);
                return;
            }
            const firstTabbableNode = tabbableElements[0];
            const lastTabbableNode = tabbableElements[tabbableElements.length - 1];
            const [focusedElement] = event.composedPath();
            if (event.shiftKey && focusedElement === firstTabbableNode) {
                event.preventDefault();
                focusElement(lastTabbableNode, rootElement);
            }
            if (!event.shiftKey && focusedElement === lastTabbableNode) {
                event.preventDefault();
                focusElement(firstTabbableNode, rootElement);
            }
        };

        const contain = (root: HTMLElement) => {
            // In the case where the app is inside an iframe, the focus trap can block the parent app to take the focus
            // So it becomes impossible to use inputs for example
            // In that case, iframe side, we see that the active element is the iframe body
            // So if we see that the activeElement is the root body, it means we want to take the focus outside the iframe
            const isFocusedElementOutsideFrame = root.ownerDocument.body === currentDocument.activeElement && isIframe;

            // If the current focused element is not in this root. E.g. no autoFocus
            // and the focused element is inside the frame, we can focus the element
            if (!root.contains(currentDocument.activeElement) && !isFocusedElementOutsideFrame) {
                // If the first tabbable element should not be focused, fall back to the container
                if (!enableInitialFocus) {
                    focusElement(root);
                } else {
                    initFocus(root);
                }
            }
        };

        // Unfortunately browsers don't trigger any focus related events when focus is lost
        // because for example the element was deleted or the new element is not focusable.
        // https://bugzilla.mozilla.org/show_bug.cgi?id=559561
        // Instead, we look for if the active element was restored to the body.
        // This idea was stolen from material ui.
        const containIntervalHandle = window.setInterval(() => {
            if (currentDocument.activeElement?.tagName === 'BODY' && isLastFocusTrap() && rootRef.current) {
                contain(rootRef.current);
            }
        }, 100);

        contain(rootRef.current);

        const handleMouseDown = () => {
            isMouseDownFocusIn = true;
        };

        const handleMouseUp = () => {
            isMouseDownFocusIn = false;
            mouseUpTime = Date.now();
        };

        currentDocument.addEventListener('mousedown', handleMouseDown, true);
        currentDocument.addEventListener('mouseup', handleMouseUp, true);
        if (!allowFocusOutside) {
            currentDocument.addEventListener('focusin', handleFocusIn, true);
        }
        currentDocument.addEventListener('keydown', handleKeyDown, true);

        return () => {
            window.clearInterval(containIntervalHandle);

            currentDocument.removeEventListener('focusin', handleFocusIn, true);
            currentDocument.removeEventListener('keydown', handleKeyDown, true);
            currentDocument.removeEventListener('mousedown', handleMouseDown, true);
            currentDocument.removeEventListener('mouseup', handleMouseUp, true);

            manager.remove(id);

            const currentActiveElement = currentDocument.activeElement;
            const targetRootElement = getTargetRootElement(currentActiveElement, currentDocument);

            const isFocusInAnotherRoot = targetRootElement && targetRootElement !== rootRef.current;
            const isFocusInThisRoot = targetRootElement && targetRootElement === rootRef.current;
            const isCurrentActiveElementFocusable = currentActiveElement && isFocusable(currentActiveElement);

            // Determine if this focus trap became inactive because of a pointer action, or if it was closed by 'esc'
            const isClosedByPointer = (mouseUpTime || 0) > (keyDownTime || 0);

            const nodeToRestore = nodeToRestoreRef.current as HTMLElement | undefined;
            nodeToRestoreRef.current = null;
            if (
                !restoreFocus ||
                (disableRestoreByPointer && isClosedByPointer) ||
                !nodeToRestore ||
                isFocusInAnotherRoot ||
                (!isFocusInThisRoot && isCurrentActiveElementFocusable)
            ) {
                return;
            }
            nodeToRestore.focus?.();
        };
    }, [active]);

    return active
        ? {
              ...(pendingRef.current && { 'data-focus-pending': pendingRef.current }),
              'data-focus-root': '1',
              tabIndex: -1,
          }
        : {
              'data-focus-root': '1',
          };
};
