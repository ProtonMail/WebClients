import type { Key, PointerEvent } from 'react';
import { Fragment, useEffect, useRef, useState } from 'react';

import type {
    NotificationOffset,
    Notification as NotificationType,
} from '@proton/app-context/notifications/interfaces';
import useInstance from '@proton/hooks/useInstance';
import clsx from '@proton/utils/clsx';
import noop from '@proton/utils/noop';

import { LiveAnnouncerProvider } from '../../components/liveAnnouncer/LiveAnnouncerProvider';
import { useAnnounce } from '../../components/liveAnnouncer/useAnnounce';
import Notification from './Notification';

const notificationGap = 4;

// Content such as "Sending undone" that switches to "Undoing send…" as soon as it mounts is read once it settles.
const TEXT_SETTLE_DELAY_MS = 150;

const getRects = (notifications: Map<Key, HTMLDivElement>) => {
    const map = new Map<Key, DOMRect>();

    for (const [key, el] of notifications.entries()) {
        if (!el) {
            continue;
        }
        map.set(key, el.getBoundingClientRect());
    }

    return map;
};

type Position = number;

const getPositions = (notifications: NotificationType[], rects: ReturnType<typeof getRects>) => {
    let top = 0;

    const map = new Map<Key, Position>();

    notifications.forEach((notification) => {
        map.set(notification.key, top);

        const height = rects.get(notification.key)?.height;
        if (height === undefined) {
            return;
        }
        top += height + notificationGap;
    });

    return map;
};

interface Props {
    notifications: NotificationType[];
    removeNotification: (id: number) => void;
    hideNotification: (id: number) => void;
    /** Stops every dismiss timer while the pointer or focus is on the notifications. */
    pauseAll?: () => void;
    resumeAll?: () => void;
    removeDuplicate: (id: number) => void;
    offset?: NotificationOffset;
}

const NotificationsStack = ({
    notifications,
    removeNotification,
    hideNotification,
    pauseAll,
    resumeAll,
    removeDuplicate,
    offset,
}: Props) => {
    const containerRef = useRef<HTMLDivElement>(null);

    // Hover and focus are tracked separately: the timers only resume once both have left,
    // e.g. moving the pointer away must not dismiss notifications while a close button still has focus.
    const interactionRef = useRef({ hovered: false, focused: false });
    // Only drives the pointermove listener below; interactionRef stays the source of truth.
    const [isHovered, setIsHovered] = useState(false);

    const updateInteraction = (change: Partial<typeof interactionRef.current>) => {
        const wasActive = interactionRef.current.hovered || interactionRef.current.focused;
        interactionRef.current = { ...interactionRef.current, ...change };
        setIsHovered(interactionRef.current.hovered);
        const isActive = interactionRef.current.hovered || interactionRef.current.focused;
        if (isActive && !wasActive) {
            pauseAll?.();
        }
        if (!isActive && wasActive) {
            resumeAll?.();
        }
    };

    // Touch has no "leave": a tap would keep the notifications paused until the next tap elsewhere.
    const handlePointerEnter = ({ pointerType }: PointerEvent<HTMLDivElement>) => {
        if (pointerType !== 'touch') {
            updateInteraction({ hovered: true });
        }
    };

    const handlePointerLeave = ({ pointerType }: PointerEvent<HTMLDivElement>) => {
        if (pointerType !== 'touch') {
            updateInteraction({ hovered: false });
        }
    };

    // Removing the notification that holds focus or sits under the pointer (e.g. its close button was clicked)
    // fires no blur or pointerleave, so check after each change, or the timers would stay paused.
    useEffect(() => {
        const change: Partial<typeof interactionRef.current> = {};
        if (interactionRef.current.focused && !containerRef.current?.contains(document.activeElement)) {
            change.focused = false;
        }
        // The container has no size of its own, so with no notification left nothing can be hovered.
        if (interactionRef.current.hovered && notifications.length === 0) {
            change.hovered = false;
        }
        if (Object.keys(change).length) {
            updateInteraction(change);
        }
    }, [notifications]);

    // When a notification is removed, the others move and may no longer be under the pointer, which fires
    // no pointerleave either. So while hovered, the first move outside the notifications ends the hover.
    useEffect(() => {
        if (!isHovered) {
            return;
        }
        const handlePointerMove = ({ target }: globalThis.PointerEvent) => {
            if (!(target instanceof Node) || !containerRef.current?.contains(target)) {
                updateInteraction({ hovered: false });
            }
        };
        document.addEventListener('pointermove', handlePointerMove);
        return () => {
            document.removeEventListener('pointermove', handlePointerMove);
        };
    }, [isHovered]);

    const notificationRefs = useInstance(() => {
        return new Map<Key, HTMLDivElement>();
    });

    const [rects, setRects] = useState(() => {
        return new Map<Key, DOMRect>();
    });

    const resizeObserverRef = useRef<ResizeObserver | null>(null);
    const callbackRefs = useInstance(() => {
        return new Map<Key, (el: HTMLDivElement | null) => void>();
    });

    useEffect(() => {
        const observer = new ResizeObserver(() => {
            setRects(getRects(notificationRefs));
        });
        resizeObserverRef.current = observer;
        for (const el of notificationRefs.values()) {
            observer.observe(el);
        }
        return () => {
            observer.disconnect();
            resizeObserverRef.current = null;
        };
    }, [notificationRefs]);

    useEffect(() => {
        const notificationIds = new Set(notifications.map((notification) => notification.key));
        for (const callbackKey of callbackRefs.keys()) {
            if (!notificationIds.has(callbackKey)) {
                callbackRefs.delete(callbackKey);
            }
        }
    }, [notifications, callbackRefs]);

    // The notifications are not live regions themselves: their text goes through the live announcer once it has
    // settled, and again whenever it changes (e.g. "Sending message" then "Message sent.").
    const announce = useAnnounce();
    const announcedTexts = useInstance(() => new Map<number, string>());

    useEffect(() => {
        for (const id of announcedTexts.keys()) {
            if (!notifications.some((notification) => notification.id === id)) {
                announcedTexts.delete(id);
            }
        }

        const cleanups = notifications.map(({ id, key, type, isClosing }) => {
            const content = notificationRefs.get(key)?.querySelector('.notification__content');
            if (isClosing || !content) {
                return noop;
            }

            let timeout: ReturnType<typeof setTimeout> | undefined;
            const announceSettledText = () => {
                clearTimeout(timeout);
                timeout = setTimeout(() => {
                    const text = content.textContent?.trim();
                    if (text && text !== announcedTexts.get(id)) {
                        announcedTexts.set(id, text);
                        announce(text, { politeness: type === 'error' || type === 'warning' ? 'assertive' : 'polite' });
                    }
                }, TEXT_SETTLE_DELAY_MS);
            };
            announceSettledText();

            const observer = new MutationObserver(announceSettledText);
            observer.observe(content, { childList: true, characterData: true, subtree: true });
            return () => {
                clearTimeout(timeout);
                observer.disconnect();
            };
        });

        return () => cleanups.forEach((cleanup) => cleanup());
    }, [notifications]);

    const positions = getPositions(notifications, rects);

    const list = notifications.map(
        ({ id, key, type, text, isClosing, showCloseButton, icon, duplicate, dataTestId }) => {
            if (!callbackRefs.has(key)) {
                callbackRefs.set(key, (el: HTMLDivElement | null) => {
                    if (el === null) {
                        const oldEl = notificationRefs.get(key);
                        if (oldEl) {
                            resizeObserverRef.current?.unobserve(oldEl);
                        }
                        notificationRefs.delete(key);
                    } else {
                        resizeObserverRef.current?.observe(el);
                        notificationRefs.set(key, el);
                    }
                });
            }

            return (
                <Fragment key={key}>
                    {duplicate.old && (
                        <Notification
                            top={positions.get(key)}
                            isClosing={true}
                            isDuplicate={true}
                            icon={duplicate.old.icon}
                            type={duplicate.old.type}
                            onClose={noop}
                            onEnter={noop}
                            onExit={noop}
                            showCloseButton={duplicate.old.showCloseButton}
                            dataTestId={duplicate.old.dataTestId}
                        >
                            {text}
                        </Notification>
                    )}
                    <Notification
                        key={duplicate.key}
                        onEnter={() => removeDuplicate(id)}
                        top={positions.get(key)}
                        ref={callbackRefs.get(key)}
                        isClosing={isClosing}
                        icon={icon}
                        type={type}
                        onClose={() => hideNotification(id)}
                        onExit={() => removeNotification(id)}
                        showCloseButton={showCloseButton}
                        dataTestId={dataTestId}
                    >
                        {text}
                    </Notification>
                </Fragment>
            );
        }
    );

    return (
        <div
            ref={containerRef}
            onPointerEnter={handlePointerEnter}
            onPointerLeave={handlePointerLeave}
            onFocus={() => updateInteraction({ focused: true })}
            // Moving focus between notifications blurs then focuses synchronously, so the timers never run in between.
            onBlur={() => updateInteraction({ focused: false })}
            className={clsx(
                'notifications-container flex flex-column items-center no-print',
                offset?.y || offset?.x || 0 > 0 ? 'notifications-container--shifted' : undefined
            )}
            style={{
                ...(offset?.y && { '--shift-custom-y': `${offset.y}px` }),
                ...(offset?.x && { '--shift-custom-x': `${offset.x}px` }),
            }}
        >
            {list}
        </div>
    );
};

const NotificationsContainer = (props: Props) => (
    <LiveAnnouncerProvider>
        <NotificationsStack {...props} />
    </LiveAnnouncerProvider>
);

export default NotificationsContainer;
