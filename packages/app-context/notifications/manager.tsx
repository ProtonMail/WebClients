import type { Dispatch, SetStateAction } from 'react';

import DOMPurify from 'dompurify';

import { IcExclamationTriangleFilled } from '@proton/icons/icons/IcExclamationTriangleFilled';
import { isElement } from '@proton/shared/lib/helpers/dom';

import { NOTIFICATION_DEFAULT_EXPIRATION_TIME } from './constants';
import type { CreateNotificationOptions, Notification, NotificationOffset } from './interfaces';

function createNotificationManager(
    setNotifications: Dispatch<SetStateAction<Notification[]>>,
    setNotificationOffset: Dispatch<NotificationOffset | undefined>
) {
    let idx = 1;
    // While the user hovers or focuses the notifications, every dismiss timer is stopped (WCAG 2.2.1).
    let isPaused = false;
    // `timeoutId` is undefined while paused, or always when `expiration` is -1 (never expires).
    const timers = new Map<number, { expiration: number; timeoutId?: ReturnType<typeof setTimeout> }>();

    const removeInterval = (id: number) => {
        const timer = timers.get(id);
        if (!timer) {
            return;
        }
        clearTimeout(timer.timeoutId);
        timers.delete(id);
    };

    const removeNotification = (id: number) => {
        if (!timers.has(id)) {
            return;
        }
        removeInterval(id);
        return setNotifications((oldNotifications) => {
            return oldNotifications.filter(({ id: otherId }) => id !== otherId);
        });
    };

    const hideNotification = (id: number) => {
        // If the page is hidden, don't hide the notification with an animation because they get stacked.
        // This is to solve e.g. offline notifications appearing when the page is hidden, and when you focus
        // the tab again, they would be visible for the animation out even if they happened a while ago.
        if (document.hidden) {
            return removeNotification(id);
        }
        return setNotifications((oldNotifications) => {
            return oldNotifications.map((oldNotification) => {
                if (oldNotification.id !== id) {
                    return oldNotification;
                }
                return {
                    ...oldNotification,
                    isClosing: true,
                };
            });
        });
    };

    const startTimer = (id: number) => {
        const timer = timers.get(id);
        if (!timer || isPaused || timer.expiration === -1 || timer.timeoutId !== undefined) {
            return;
        }
        timer.timeoutId = setTimeout(() => hideNotification(id), timer.expiration);
    };

    // Stops every dismiss timer. Notifications created while paused wait too.
    const pauseAll = () => {
        isPaused = true;
        timers.forEach((timer) => {
            clearTimeout(timer.timeoutId);
            timer.timeoutId = undefined;
        });
    };

    // Restarts every timer with its full expiration rather than the time left, so the user gets a full read again.
    const resumeAll = () => {
        isPaused = false;
        timers.forEach((_, id) => startTimer(id));
    };

    const createNotification = ({
        id = idx++,
        key,
        expiration = NOTIFICATION_DEFAULT_EXPIRATION_TIME,
        type = 'success',
        text,
        preWrap,
        showCloseButton = true,
        icon = type === 'warning' || type === 'error' ? IcExclamationTriangleFilled : undefined,
        deduplicate = true,
        ...rest
    }: CreateNotificationOptions) => {
        if (timers.has(id)) {
            throw new Error('notification already exists');
        }

        if (idx >= 1000) {
            idx = 0;
        }

        if (key === undefined) {
            key = typeof text === 'string' && deduplicate ? text : id;
        }

        if (typeof text === 'string') {
            const sanitizedElement = DOMPurify.sanitize(text, {
                RETURN_DOM: true,
                ALLOWED_TAGS: ['b', 'a', 'i', 'em', 'strong', 'br', 'p', 'span'],
                ALLOWED_ATTR: ['href'],
            });
            const containsHTML =
                sanitizedElement instanceof Element &&
                sanitizedElement?.childNodes &&
                Array.from(sanitizedElement.childNodes).some(isElement);
            if (containsHTML) {
                sanitizedElement.querySelectorAll('a').forEach((node) => {
                    if (node.tagName === 'A') {
                        node.setAttribute('rel', 'noopener noreferrer');
                        node.setAttribute('target', '_blank');
                        node.setAttribute('class', 'color-inherit');
                    }
                });
                expiration = Math.max(NOTIFICATION_DEFAULT_EXPIRATION_TIME, expiration);
                if (preWrap) {
                    text = <span className="text-pre-wrap">{sanitizedElement.innerHTML}</span>;
                } else {
                    text = <div dangerouslySetInnerHTML={{ __html: sanitizedElement.innerHTML }} />;
                }
            }
        }

        setNotifications((oldNotifications) => {
            const newNotification: Notification = {
                id,
                key: key!,
                type,
                text,
                ...rest,
                isClosing: false,
                showCloseButton,
                icon,
                duplicate: {
                    key: 1,
                    state: 'init',
                    old: undefined,
                },
            };

            if (deduplicate) {
                const duplicateOldNotification = oldNotifications.find(
                    (oldNotification) => oldNotification.key === key
                );
                if (duplicateOldNotification) {
                    removeInterval(duplicateOldNotification.id);
                    return oldNotifications.map((oldNotification) => {
                        if (oldNotification === duplicateOldNotification) {
                            const hasOldDuplicate =
                                !!oldNotification.duplicate.old || oldNotification.duplicate.state === 'init';
                            return {
                                ...newNotification,
                                duplicate: {
                                    old: hasOldDuplicate ? oldNotification.duplicate.old : oldNotification,
                                    state: oldNotification.duplicate.state,
                                    key: hasOldDuplicate
                                        ? oldNotification.duplicate.key
                                        : oldNotification.duplicate.key + 1,
                                },
                                key: duplicateOldNotification.key,
                            };
                        }
                        return oldNotification;
                    });
                }
            }
            return [newNotification, ...oldNotifications];
        });

        timers.set(id, { expiration });
        startTimer(id);

        return id;
    };

    const removeDuplicate = (id: number) => {
        return setNotifications((oldNotifications) => {
            return oldNotifications.map((oldNotification) => {
                if (oldNotification.id !== id) {
                    return oldNotification;
                }
                return {
                    ...oldNotification,
                    duplicate: {
                        old: undefined,
                        state: 'removed',
                        key: oldNotification.duplicate.key,
                    },
                };
            });
        });
    };

    const clearNotifications = () => {
        timers.forEach(({ timeoutId }) => {
            clearTimeout(timeoutId);
        });

        timers.clear();

        return setNotifications([]);
    };

    return {
        setOffset: setNotificationOffset,
        removeDuplicate,
        createNotification,
        removeNotification,
        hideNotification,
        pauseAll,
        resumeAll,
        clearNotifications,
    };
}

type FullNotificationsManager = ReturnType<typeof createNotificationManager>;

export type NotificationsManager = Omit<FullNotificationsManager, 'pauseAll' | 'resumeAll'> &
    Partial<Pick<FullNotificationsManager, 'pauseAll' | 'resumeAll'>>;

export default createNotificationManager;
