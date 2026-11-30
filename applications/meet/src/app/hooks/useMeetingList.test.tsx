import type { ReactNode } from 'react';

import { fireEvent, render, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';

import type { CreateNotificationOptions } from '@proton/app-context/notifications/interfaces';
import type { Meeting } from '@proton/shared/lib/interfaces/Meet';

import { useMeetingList } from './useMeetingList';

const mocks = vi.hoisted(() => ({
    createNotification: vi.fn((_options: CreateNotificationOptions) => 1),
    createMeeting: vi.fn(),
    activeMeetings: [] as Meeting[],
}));

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mocks.createNotification }),
}));
vi.mock('@proton/meet/hooks/useCreateMeeting', () => ({
    useCreateMeeting: () => ({ createMeeting: mocks.createMeeting }),
}));
vi.mock('@proton/meet/hooks/useGetMeetingDependencies', () => ({
    useGetMeetingDependencies: () => vi.fn(),
}));
vi.mock('@proton/meet/store/hooks/useMeetings', () => ({
    useGetMeetings: () => vi.fn(),
    useMeetings: () => [mocks.activeMeetings, false],
}));
vi.mock('./useRotatePersonalMeetingLink', () => ({
    useRotatePersonalMeetingLink: () => ({ rotatePersonalMeeting: vi.fn() }),
}));

describe('useMeetingList', () => {
    afterEach(() => {
        vi.unstubAllGlobals();
        vi.clearAllMocks();
    });

    it('shows a persistent error with a Refresh page button that reloads when the personal meeting cannot be created', async () => {
        const reload = vi.fn();
        vi.stubGlobal('location', { ...window.location, reload });
        mocks.createMeeting.mockRejectedValue(new Error('create failed'));

        renderHook(() => useMeetingList());

        await waitFor(() => expect(mocks.createNotification).toHaveBeenCalledTimes(1));

        const [notification] = mocks.createNotification.mock.calls[0];
        expect(notification.type).toBe('error');
        expect(notification.expiration).toBe(-1);

        render(<>{notification.text as ReactNode}</>);
        expect(screen.getByText('Personal meeting not created.')).toBeInTheDocument();
        expect(screen.queryByText(/Refresh the page to try again/)).not.toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Refresh page' }));
        expect(reload).toHaveBeenCalledTimes(1);
    });

    it('does not show the error again when the personal meeting creation fails again after a meetings refresh', async () => {
        mocks.createMeeting.mockRejectedValue(new Error('create failed'));

        const { rerender } = renderHook(() => useMeetingList());
        await waitFor(() => expect(mocks.createNotification).toHaveBeenCalledTimes(1));

        mocks.activeMeetings = [];
        rerender();
        await waitFor(() => expect(mocks.createMeeting).toHaveBeenCalledTimes(2));
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
    });

    it('shows one error when two personal meeting creations in flight both fail', async () => {
        const pendingCreations: ((error: Error) => void)[] = [];
        mocks.createMeeting.mockImplementation(() => new Promise((_resolve, reject) => pendingCreations.push(reject)));

        const { rerender } = renderHook(() => useMeetingList());
        await waitFor(() => expect(mocks.createMeeting).toHaveBeenCalledTimes(1));

        mocks.activeMeetings = [];
        rerender();
        await waitFor(() => expect(mocks.createMeeting).toHaveBeenCalledTimes(2));

        pendingCreations.forEach((reject) => reject(new Error('create failed')));
        await new Promise((resolve) => setTimeout(resolve, 0));

        expect(mocks.createNotification).toHaveBeenCalledTimes(1);
    });
});
