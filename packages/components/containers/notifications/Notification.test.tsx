import { render, screen } from '@testing-library/react';

import type { NotificationType } from '@proton/app-context/notifications/interfaces';
import noop from '@proton/utils/noop';

import Notification from './Notification';

describe('Notification', () => {
    // The container announces the text through the live announcer
    it.each<NotificationType>(['error', 'warning', 'success', 'info'])(
        'should not make a %s notification a live region',
        (type) => {
            render(
                <Notification type={type} top={0} isClosing={false} onEnter={noop} onExit={noop}>
                    hello
                </Notification>
            );

            const notification = screen.getByText('hello').closest('.notification');
            expect(notification).not.toHaveAttribute('role');
            expect(notification).not.toHaveAttribute('aria-live');
        }
    );
});
