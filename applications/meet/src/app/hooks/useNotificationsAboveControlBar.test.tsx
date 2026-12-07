import { render } from '@testing-library/react';

import NotificationsChildren from '@proton/components/containers/notifications/Children';
import NotificationsProvider from '@proton/components/containers/notifications/Provider';

import { useNotificationsAboveControlBar } from './useNotificationsAboveControlBar';

const MeetingView = () => {
    useNotificationsAboveControlBar();
    return null;
};

const renderApp = (isInMeeting: boolean) => {
    const app = (inMeeting: boolean) => (
        <NotificationsProvider>
            {inMeeting && <MeetingView />}
            <NotificationsChildren />
        </NotificationsProvider>
    );
    const { container, rerender } = render(app(isInMeeting));
    const notificationsContainer = container.querySelector<HTMLElement>('.notifications-container')!;

    return { notificationsContainer, setInMeeting: (inMeeting: boolean) => rerender(app(inMeeting)) };
};

describe('useNotificationsAboveControlBar', () => {
    it('raises toasts above the control bar while the meeting view is shown', () => {
        const { notificationsContainer } = renderApp(true);

        expect(notificationsContainer).toHaveClass('notifications-container--shifted');
    });

    it('puts toasts back at their default place when the meeting view closes', () => {
        const { notificationsContainer, setInMeeting } = renderApp(true);

        setInMeeting(false);

        expect(notificationsContainer).not.toHaveClass('notifications-container--shifted');
    });

    it('leaves toasts at their default place outside the meeting view', () => {
        const { notificationsContainer } = renderApp(false);

        expect(notificationsContainer).not.toHaveClass('notifications-container--shifted');
    });
});
