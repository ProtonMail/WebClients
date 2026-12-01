import { useEffect, useState } from 'react';

import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import type { Notification } from '@proton/app-context/notifications/interfaces';
import createNotificationManager from '@proton/app-context/notifications/manager';
import noop from '@proton/utils/noop';

import NotificationsContainer from './Container';

let manager: ReturnType<typeof createNotificationManager>;

const Harness = () => {
    const [notifications, setNotifications] = useState<Notification[]>([]);
    const [instance] = useState(() => createNotificationManager(setNotifications, noop));
    manager = instance;

    return (
        <NotificationsContainer
            notifications={notifications}
            removeNotification={instance.removeNotification}
            removeDuplicate={instance.removeDuplicate}
            hideNotification={instance.hideNotification}
            pauseAll={instance.pauseAll}
            resumeAll={instance.resumeAll}
        />
    );
};

// The visible notification, not its copy in the live regions
const getToast = (text: string) =>
    screen.getByText(text, { selector: '.notification__content' }).closest('.notification');

const setup = () => {
    render(<Harness />);
    let id = 0;
    act(() => {
        id = manager.createNotification({
            text: (
                <>
                    <button type="button">First</button>
                    <button type="button">Second</button>
                </>
            ),
            showCloseButton: false,
            expiration: 5000,
        });
    });

    const toast = () => document.querySelector<HTMLElement>('.notification');
    return {
        toast,
        isClosing: () => toast()?.className.includes('notification--out') ?? false,
        // What clicking the close button does, once its closing animation ends
        close: () => {
            act(() => {
                manager.hideNotification(id);
            });
            act(() => {
                manager.removeNotification(id);
            });
        },
        first: screen.getByRole('button', { name: 'First' }),
        second: screen.getByRole('button', { name: 'Second' }),
        advance: (ms: number) => {
            act(() => {
                vi.advanceTimersByTime(ms);
            });
        },
    };
};

describe('NotificationsContainer', () => {
    beforeEach(() => {
        vi.useFakeTimers();
        vi.stubGlobal(
            'ResizeObserver',
            class {
                observe = noop;
                unobserve = noop;
                disconnect = noop;
            }
        );
    });

    afterEach(() => {
        vi.useRealTimers();
        vi.unstubAllGlobals();
    });

    describe('announcements', () => {
        // The live announcer writes into one of two regions per politeness
        const announced = (politeness: 'polite' | 'assertive') =>
            Array.from(document.querySelectorAll(`[aria-live="${politeness}"]`))
                .map((region) => region.textContent)
                .filter(Boolean);
        const create = (options: Parameters<typeof manager.createNotification>[0]) => {
            act(() => {
                manager.createNotification(options);
            });
        };
        const advance = (ms: number) => {
            act(() => {
                vi.advanceTimersByTime(ms);
            });
        };

        it('should not make the notifications a live region', () => {
            const { container } = render(<Harness />);

            expect(container.querySelector('.notifications-container')).not.toHaveAttribute('aria-live');
        });

        it.each([
            ['success', 'polite'],
            ['info', 'polite'],
            ['error', 'assertive'],
            ['warning', 'assertive'],
        ] as const)('should announce a %s notification politeness %s', (type, politeness) => {
            render(<Harness />);

            create({ type, text: 'Saved' });
            advance(500);

            expect(announced(politeness)).toEqual(['Saved']);
            expect(announced(politeness === 'polite' ? 'assertive' : 'polite')).toEqual([]);
        });

        it('should announce the text again when it changes', async () => {
            const Sending = () => {
                const [sent, setSent] = useState(false);
                return (
                    <button type="button" onClick={() => setSent(true)}>
                        {sent ? 'Message sent.' : 'Sending message'}
                    </button>
                );
            };
            render(<Harness />);

            create({ text: <Sending />, expiration: -1 });
            advance(500);
            expect(announced('polite')).toEqual(['Sending message']);

            fireEvent.click(screen.getByRole('button', { name: 'Sending message' }));
            // MutationObserver callbacks run as microtasks
            await act(async () => {});
            advance(1000);
            expect(announced('polite')).toContain('Message sent.');
        });

        it('should announce only the settled text of content that changes as it mounts', () => {
            const Undoing = () => {
                const [loading, setLoading] = useState(false);
                useEffect(() => {
                    setLoading(true);
                }, []);
                return <>{loading ? 'Undoing send...' : 'Sending undone'}</>;
            };
            render(<Harness />);

            create({ text: <Undoing />, expiration: -1 });
            advance(500);

            expect(announced('polite')).toEqual(['Undoing send...']);
        });
    });

    it('should dismiss a notification nobody interacts with', () => {
        const { isClosing, advance } = setup();

        advance(5000);

        expect(isClosing()).toBe(true);
    });

    it('should keep notifications while hovered, and restart the full time when the pointer leaves', () => {
        const { toast, isClosing, advance } = setup();

        fireEvent.pointerEnter(toast()!, { pointerType: 'mouse' });
        advance(60000);
        expect(isClosing()).toBe(false);

        fireEvent.pointerLeave(toast()!, { pointerType: 'mouse' });
        advance(4999);
        expect(isClosing()).toBe(false);
        advance(1);
        expect(isClosing()).toBe(true);
    });

    it('should ignore touch, which has no leave event', () => {
        const { toast, isClosing, advance } = setup();

        fireEvent.pointerEnter(toast()!, { pointerType: 'touch' });
        advance(5000);

        expect(isClosing()).toBe(true);
    });

    it('should keep a notification that arrives while the pointer is on the stack', () => {
        const { toast, advance } = setup();

        fireEvent.pointerEnter(toast()!, { pointerType: 'mouse' });
        act(() => {
            manager.createNotification({ text: 'later', type: 'info', expiration: 5000 });
        });
        advance(60000);

        expect(getToast('later')).not.toHaveClass('notification--out');
    });

    it('should keep notifications while focus is inside, including when it moves between them', () => {
        const { first, second, isClosing, advance } = setup();

        act(() => {
            first.focus();
        });
        act(() => {
            second.focus();
        });
        advance(60000);
        expect(isClosing()).toBe(false);

        act(() => {
            second.blur();
        });
        advance(5000);
        expect(isClosing()).toBe(true);
    });

    it('should stay paused when the pointer leaves while focus is still inside', () => {
        const { toast, first, isClosing, advance } = setup();

        fireEvent.pointerEnter(toast()!, { pointerType: 'mouse' });
        act(() => {
            first.focus();
        });
        fireEvent.pointerLeave(toast()!, { pointerType: 'mouse' });
        advance(60000);

        expect(isClosing()).toBe(false);
    });

    it('should resume when the focused notification is removed', () => {
        const { first, advance } = setup();

        act(() => {
            first.focus();
        });
        act(() => {
            manager.clearNotifications();
        });
        act(() => {
            manager.createNotification({ text: 'next', type: 'info', expiration: 5000 });
        });
        advance(5000);

        expect(getToast('next')).toHaveClass('notification--out');
    });

    it('should resume when the hovered notification is removed, which fires no pointerleave', () => {
        const { toast, close, advance } = setup();

        fireEvent.pointerEnter(toast()!, { pointerType: 'mouse' });
        close();
        act(() => {
            manager.createNotification({ text: 'next', type: 'info', expiration: 5000 });
        });
        advance(5000);

        expect(getToast('next')).toHaveClass('notification--out');
    });

    it('should resume on the next pointer move outside, when the notification under the pointer is removed', () => {
        const { toast, close, advance } = setup();
        act(() => {
            manager.createNotification({ text: 'other', type: 'info', expiration: 5000 });
        });

        fireEvent.pointerEnter(toast()!, { pointerType: 'mouse' });
        close();
        advance(60000);
        expect(getToast('other')).not.toHaveClass('notification--out');

        fireEvent.pointerMove(document.body, { pointerType: 'mouse' });
        advance(5000);
        expect(getToast('other')).toHaveClass('notification--out');
    });

    it('should stay paused while the pointer moves over the notifications', () => {
        const { toast, isClosing, advance } = setup();

        fireEvent.pointerEnter(toast()!, { pointerType: 'mouse' });
        fireEvent.pointerMove(toast()!, { pointerType: 'mouse' });
        advance(60000);

        expect(isClosing()).toBe(false);
    });
});
