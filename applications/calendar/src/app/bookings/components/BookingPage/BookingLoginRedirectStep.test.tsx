import { act, fireEvent, render, screen } from '@testing-library/react';
import { vi } from 'vitest';

import { BookingLoginRedirectStep } from './BookingLoginRedirectStep';

const setup = (props: Partial<Parameters<typeof BookingLoginRedirectStep>[0]> = {}) => {
    const onLogin = vi.fn();
    const onCancel = vi.fn();
    render(
        <BookingLoginRedirectStep email="jane@proton.me" seconds={3} onLogin={onLogin} onCancel={onCancel} {...props} />
    );
    return { onLogin, onCancel };
};

describe('BookingLoginRedirectStep', () => {
    beforeEach(() => {
        vi.useFakeTimers();
    });

    afterEach(() => {
        vi.useRealTimers();
    });

    it('shows the address and counts down to the redirect', () => {
        const { onLogin } = setup();

        expect(screen.getByText('jane@proton.me')).toBeInTheDocument();
        expect(screen.getByText('Redirecting you to the login in 3 seconds')).toBeInTheDocument();

        // One tick at a time, each one schedules the next after a render
        for (let i = 0; i < 2; i++) {
            act(() => {
                vi.advanceTimersByTime(1000);
            });
        }
        expect(screen.getByText('Redirecting you to the login in 1 second')).toBeInTheDocument();
        expect(onLogin).not.toHaveBeenCalled();

        act(() => {
            vi.advanceTimersByTime(1000);
        });
        expect(onLogin).toHaveBeenCalledTimes(1);
    });

    it('goes to the login right away on click', () => {
        const { onLogin } = setup();

        fireEvent.click(screen.getByRole('button', { name: 'Log in now' }));
        expect(onLogin).toHaveBeenCalledTimes(1);
    });

    it('lets the booker cancel', () => {
        const { onCancel } = setup();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
        expect(onCancel).toHaveBeenCalledTimes(1);
    });
});
