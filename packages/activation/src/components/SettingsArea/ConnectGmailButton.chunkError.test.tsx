import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { EASY_SWITCH_SOURCES } from '../../interface';
import ConnectGmailButton from './ConnectGmailButton';

const mockCreateNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: mockCreateNotification }),
}));

vi.mock('../../byoe/useBYOEConnectFlow', async () => {
    const { useState } = await import('react');
    return {
        useBYOEConnectFlow: () => {
            const [request, setRequest] = useState<{ type: 'connect' } | undefined>();
            return {
                disabled: false,
                hasAccessToBYOE: true,
                request,
                handleAddForwarding: () => setRequest({ type: 'connect' }),
                clearRequest: () => setRequest(undefined),
            };
        },
    };
});

// The chunk of the flow cannot be downloaded
vi.mock('./ConnectGmailFlow', () => {
    throw new Error('Loading chunk failed');
});

describe('ConnectGmailButton when the flow cannot be loaded', () => {
    it('should notify the user and keep the page alive', async () => {
        vi.spyOn(console, 'error').mockImplementation(() => {});
        render(<ConnectGmailButton source={EASY_SWITCH_SOURCES.ACCOUNT_WEB_SETTINGS} />);

        fireEvent.click(screen.getByTestId('ProviderButton:googleCardForward'));

        await waitFor(() =>
            expect(mockCreateNotification).toHaveBeenCalledWith({
                type: 'error',
                text: 'Something went wrong. Reload the page and try again.',
            })
        );
        expect(screen.getByTestId('ProviderButton:googleCardForward')).toBeInTheDocument();
    });
});
