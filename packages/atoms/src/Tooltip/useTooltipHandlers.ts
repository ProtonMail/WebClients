import type { FocusEvent, MutableRefObject, PointerEvent } from 'react';
import { useEffect, useRef } from 'react';

import usePrevious from '@proton/hooks/usePrevious';

const LONG_TAP_TIMEOUT = 500;
const OPEN_DELAY_TIMEOUT = 1000;
const CLOSE_DELAY_TIMEOUT = 250;
// Time for the pointer to cross the gap between the trigger and the tooltip (WCAG 1.4.13 hoverable),
// even when `closeDelay` is 0
const MIN_POINTER_LEAVE_CLOSE_DELAY = 100;

let visibleTimeout = 0;
let visibleTimeoutOwner = 0;
let globalId = 0;

enum State {
    Opened = 0,
    Closing = 1,
}

type CloseCb = (immediate?: boolean) => void;
type OpenCb = (immediate?: boolean) => void;

const tooltips = new Map<number, { state: State; close: MutableRefObject<CloseCb> }>();

const matchesFocusVisible = (element: Element) => {
    try {
        return element.matches(':focus-visible');
    } catch {
        // Unsupported selector (Safari < 15.4)
        return true;
    }
};

const closePendingTooltips = () => {
    for (const [id, entry] of tooltips) {
        if (entry.state === State.Closing) {
            entry.close.current();
            tooltips.delete(id);
        }
    }
};

interface Props {
    open: OpenCb;
    close: CloseCb;
    isOpen: boolean;
    isExternalOpen?: boolean;
    openDelay?: number;
    closeDelay?: number;
    longTapDelay?: number;
    focusVisibleOnly?: boolean;
    ownerDocument?: Document;
}

export const useTooltipHandlers = ({
    open: outsideOpen,
    close: outsideClose,
    isOpen,
    isExternalOpen,
    openDelay = OPEN_DELAY_TIMEOUT,
    closeDelay = CLOSE_DELAY_TIMEOUT,
    longTapDelay = LONG_TAP_TIMEOUT,
    focusVisibleOnly = false,
    ownerDocument,
}: Props) => {
    const idRef = useRef(-1);
    if (idRef.current === -1) {
        idRef.current = ++globalId;
    }
    const id = idRef.current;

    const closeTimeoutRef = useRef(0);
    const longTapTimeoutRef = useRef(0);
    const ignoreFocusRef = useRef(false);
    const windowRefocusTargetRef = useRef<EventTarget | null>(null);
    const ignoreNonTouchEventsRef = useRef(false);
    const ignoreNonTouchEventsTimeoutRef = useRef(0);
    const closeRef = useRef(outsideClose);
    const openRef = useRef(outsideOpen);
    const wasExternallyOpened = usePrevious(isExternalOpen);
    const triggerRef = useRef<HTMLElement | null>(null);
    const currentDocument = ownerDocument ?? document;

    const isTriggerFocused = () => {
        const trigger = triggerRef.current;
        return !!trigger && trigger.ownerDocument.activeElement === trigger;
    };

    useEffect(() => {
        const entry = tooltips.get(id);
        if (!entry) {
            return;
        }
        closeRef.current = outsideClose;
        openRef.current = outsideOpen;
    });

    useEffect(() => {
        return () => {
            window.clearTimeout(closeTimeoutRef.current);
            window.clearTimeout(longTapTimeoutRef.current);
            window.clearTimeout(ignoreNonTouchEventsTimeoutRef.current);
            // A pending open would otherwise add this tooltip to the map after unmount, and it would never leave
            if (visibleTimeoutOwner === id) {
                window.clearTimeout(visibleTimeout);
            }
            tooltips.get(id)?.close.current();
            tooltips.delete(id);
        };
    }, [id]);

    const open = (immediate?: boolean) => {
        window.clearTimeout(visibleTimeout);
        window.clearTimeout(closeTimeoutRef.current);
        const oldTooltip = tooltips.get(id);
        tooltips.set(id, { state: State.Opened, close: closeRef });
        if (oldTooltip?.state === State.Closing) {
            return;
        }
        closePendingTooltips();
        openRef.current(immediate);
    };

    const closeAfter = (delay: number) => {
        window.clearTimeout(visibleTimeout);
        // Trying to close something that isn't open.
        if (tooltips.get(id)?.state !== State.Opened) {
            return;
        }

        window.clearTimeout(closeTimeoutRef.current);
        if (!delay) {
            outsideClose();
            tooltips.delete(id);
            return;
        }

        tooltips.set(id, { state: State.Closing, close: closeRef });
        closeTimeoutRef.current = window.setTimeout(() => {
            const entry = tooltips.get(id);
            if (entry?.state === State.Closing) {
                entry.close.current(false);
                tooltips.delete(id);
            }
        }, delay);
    };

    // Takes no arguments: it's also used directly as a `touchstart` listener
    const close = () => closeAfter(closeDelay);

    const closeOnPointerLeave = () => closeAfter(Math.max(closeDelay, MIN_POINTER_LEAVE_CLOSE_DELAY));

    const handleCloseTooltip = () => {
        window.clearTimeout(longTapTimeoutRef.current);
        longTapTimeoutRef.current = 0;
        window.clearTimeout(ignoreNonTouchEventsTimeoutRef.current);
        // Clear non-touch events after a small timeout to avoid the focus event accidentally triggering it after touchend
        // touchstart -> touchend -> focus
        ignoreNonTouchEventsTimeoutRef.current = window.setTimeout(() => {
            ignoreNonTouchEventsRef.current = false;
        }, 100);
        close();
    };

    useEffect(() => {
        if (!focusVisibleOnly) {
            return;
        }
        const resetWindowRefocus = (event: Event) => {
            if (event.target !== windowRefocusTargetRef.current) {
                windowRefocusTargetRef.current = null;
            }
        };
        currentDocument.addEventListener('focusin', resetWindowRefocus, true);
        return () => {
            currentDocument.removeEventListener('focusin', resetWindowRefocus, true);
        };
    }, [focusVisibleOnly, currentDocument]);

    useEffect(() => {
        if (!isOpen) {
            return;
        }
        // Edge case for elements that don't gain focus, they'll never receive a blur event to close the tooltip
        // for example if long-tapping a span with text, this is to force close the tooltip on next touchstart
        currentDocument.addEventListener('touchstart', close);
        return () => {
            currentDocument.removeEventListener('touchstart', close);
        };
    }, [isOpen, close, currentDocument]);

    const handleTouchStart = () => {
        window.clearTimeout(ignoreNonTouchEventsTimeoutRef.current);
        ignoreNonTouchEventsTimeoutRef.current = 0;
        window.clearTimeout(longTapTimeoutRef.current);
        // Initiate a long-tap timer to open the tooltip on touch devices
        longTapTimeoutRef.current = window.setTimeout(() => {
            open();
            longTapTimeoutRef.current = 0;
        }, longTapDelay);
        // Also set to ignore non-touch events
        ignoreNonTouchEventsRef.current = true;
    };

    const handleTouchEnd = () => {
        // Tooltip was opened from a long tap, no need to close
        if (isOpen && !longTapTimeoutRef.current) {
            return;
        }
        // Otherwise it's either not opened or it wasn't opened from the long tap, so we can set to close the tooltip
        window.clearTimeout(longTapTimeoutRef.current);
        longTapTimeoutRef.current = 0;
        handleCloseTooltip();
    };

    const handleMouseEnter = () => {
        if (ignoreNonTouchEventsRef.current) {
            return;
        }
        window.clearTimeout(visibleTimeout);
        if (tooltips.size || !openDelay || isOpen) {
            open();
        } else {
            visibleTimeoutOwner = id;
            visibleTimeout = window.setTimeout(() => {
                open(false);
            }, openDelay);
        }
    };

    const handleMouseDown = () => {
        if (ignoreNonTouchEventsRef.current) {
            return;
        }
        // Close the tooltip on mouse down, and ignore the upcoming focus event (on chrome)
        ignoreFocusRef.current = true;
        close();
    };

    const handleMouseLeave = () => {
        // Reset ignore focus when leaving the element
        ignoreFocusRef.current = false;
        if (ignoreNonTouchEventsRef.current) {
            return;
        }
        closeOnPointerLeave();
    };

    const handleFocus = (event?: FocusEvent<HTMLElement>) => {
        const isWindowRefocus = !!windowRefocusTargetRef.current;
        windowRefocusTargetRef.current = null;
        // Reset ignore focus if it's set. Manages the case for
        // mousedown -> mouseup -> focus
        // and mouseleave never triggered, just as a safety mechanism to reset ignore
        if (ignoreNonTouchEventsRef.current || ignoreFocusRef.current) {
            ignoreFocusRef.current = false;
            return;
        }
        if (
            focusVisibleOnly &&
            (isWindowRefocus || (event?.currentTarget && !matchesFocusVisible(event.currentTarget)))
        ) {
            return;
        }
        open();
    };

    const handleFocusVisibleOnlyBlur = (event?: FocusEvent<HTMLElement>) => {
        const target = event?.currentTarget;
        // Window lost focus; the browser refocuses the element on return
        windowRefocusTargetRef.current = target && target.ownerDocument.activeElement === target ? target : null;
        handleCloseTooltip();
    };

    useEffect(() => {
        /**
         * if `isExternalOpen` shifted from being `true`
         * to `undefined` we can safely close the tooltip :
         * the tooltip is no longer externally controllable
         * (ie: errored InputField lost focus)
         */
        if (isExternalOpen === undefined) {
            if (wasExternallyOpened) {
                close();
            }

            return;
        }

        if (isExternalOpen && !isOpen) {
            return open();
        }

        if (!isExternalOpen && isOpen) {
            return close();
        }
    }, [isExternalOpen, isOpen]);

    useEffect(() => {
        // Controlled tooltips (e.g. InputField errors) are dismissed by their owner
        if (!isOpen || isExternalOpen !== undefined) {
            return;
        }
        const handleKeyDown = (event: KeyboardEvent) => {
            if (event.key !== 'Escape' || event.isComposing || tooltips.get(id)?.state !== State.Opened) {
                return;
            }
            // When focus is on the trigger, the first Escape only dismisses the tooltip (capture phase,
            // before the modal or dropdown around it) and the next one reaches them. A tooltip only
            // hovered while focus is elsewhere closes without taking the key from that element.
            if (isTriggerFocused()) {
                event.stopPropagation();
            }
            window.clearTimeout(visibleTimeout);
            window.clearTimeout(closeTimeoutRef.current);
            tooltips.delete(id);
            outsideClose();
        };
        currentDocument.addEventListener('keydown', handleKeyDown, true);
        return () => {
            currentDocument.removeEventListener('keydown', handleKeyDown, true);
        };
    }, [isOpen, isExternalOpen, id, currentDocument]);

    // The tooltip stays open while hovered, so its content can be read (WCAG 1.4.13).
    // The pointer entering it only cancels a pending close: it never opens or re-animates the tooltip.
    // Touch is ignored: tapping the tooltip starts closing it (document `touchstart`), and the
    // compatibility mouse events that follow the tap must not cancel that.
    const handleTooltipPointerEnter = (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'touch') {
            return;
        }
        if (tooltips.get(id)?.state === State.Closing) {
            open();
        }
    };

    // A tooltip opened by focusing its trigger stays open while the trigger has focus
    const handleTooltipPointerLeave = (event: PointerEvent<HTMLElement>) => {
        if (event.pointerType === 'touch' || isTriggerFocused()) {
            return;
        }
        closeOnPointerLeave();
    };

    if (isExternalOpen !== undefined) {
        return { triggerHandlers: {}, tooltipHandlers: {}, triggerRef };
    }

    return {
        triggerHandlers: {
            onTouchEnd: handleTouchEnd,
            onTouchStart: handleTouchStart,
            onMouseDown: handleMouseDown,
            onMouseEnter: handleMouseEnter,
            onMouseLeave: handleMouseLeave,
            onFocus: handleFocus,
            onBlur: focusVisibleOnly ? handleFocusVisibleOnlyBlur : handleCloseTooltip,
        },
        tooltipHandlers: {
            onPointerEnter: handleTooltipPointerEnter,
            onPointerLeave: handleTooltipPointerLeave,
        },
        triggerRef,
    };
};
