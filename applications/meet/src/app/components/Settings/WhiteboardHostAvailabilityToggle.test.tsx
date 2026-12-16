import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useMeetCoreClient } from '../../contexts/MeetCoreClientContext';
import { useWhiteboardAvailability } from '../../hooks/whiteboard/useWhiteboardAvailability';
import { WhiteboardHostAvailabilityToggle } from './WhiteboardHostAvailabilityToggle';

const createNotification = vi.fn();

vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
vi.mock('@proton/meet/store/hooks', () => ({ useMeetSelector: () => 'meeting-link' }));
vi.mock('../../contexts/MeetCoreClientContext', () => ({ useMeetCoreClient: vi.fn() }));
vi.mock('../../hooks/whiteboard/useWhiteboardAvailability', () => ({ useWhiteboardAvailability: vi.fn() }));

const useClient = (client: object) =>
    vi.mocked(useMeetCoreClient).mockReturnValue(client as ReturnType<typeof useMeetCoreClient>);

const toggle = () => screen.getByRole('checkbox', { name: 'Allow whiteboard' });

describe('WhiteboardHostAvailabilityToggle', () => {
    beforeEach(() => {
        createNotification.mockClear();
    });

    it('is on and says everyone can use the whiteboard while it is allowed', () => {
        vi.mocked(useWhiteboardAvailability).mockReturnValue({ isWhiteboardDisabled: false });
        useClient({ setWhiteboardAvailabilityAsHost: vi.fn() });

        render(<WhiteboardHostAvailabilityToggle />);

        expect(toggle()).toBeChecked();
        expect(toggle()).toHaveAccessibleDescription('Everyone in the meeting can use the whiteboard');
    });

    it('is off and says no one can use the whiteboard while it is turned off', () => {
        vi.mocked(useWhiteboardAvailability).mockReturnValue({ isWhiteboardDisabled: true });
        useClient({ setWhiteboardAvailabilityAsHost: vi.fn() });

        render(<WhiteboardHostAvailabilityToggle />);

        expect(toggle()).not.toBeChecked();
        expect(toggle()).toHaveAccessibleDescription('No one can use the whiteboard');
    });

    it.each([
        { isWhiteboardDisabled: false, next: false },
        { isWhiteboardDisabled: true, next: true },
    ])(
        'asks meet-core to set the whiteboard available: $next when the setting was disabled: $isWhiteboardDisabled',
        async ({ isWhiteboardDisabled, next }) => {
            vi.mocked(useWhiteboardAvailability).mockReturnValue({ isWhiteboardDisabled });
            const setWhiteboardAvailabilityAsHost = vi.fn().mockResolvedValue(undefined);
            useClient({ setWhiteboardAvailabilityAsHost });

            render(<WhiteboardHostAvailabilityToggle />);
            fireEvent.click(toggle());

            await waitFor(() => expect(toggle()).toBeEnabled());
            expect(setWhiteboardAvailabilityAsHost).toHaveBeenCalledWith('meeting-link', next);
            expect(createNotification).not.toHaveBeenCalled();
        }
    );

    it('says the setting was not saved when meet-core fails', async () => {
        vi.mocked(useWhiteboardAvailability).mockReturnValue({ isWhiteboardDisabled: false });
        useClient({ setWhiteboardAvailabilityAsHost: vi.fn().mockRejectedValue(new Error('Internal server error')) });

        render(<WhiteboardHostAvailabilityToggle />);
        fireEvent.click(toggle());

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Setting not saved. Try again.' })
        );
    });

    it('says the setting was not saved when this meet-core cannot set it yet', async () => {
        vi.mocked(useWhiteboardAvailability).mockReturnValue({ isWhiteboardDisabled: false });
        useClient({});

        render(<WhiteboardHostAvailabilityToggle />);
        fireEvent.click(toggle());

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Setting not saved. Try again.' })
        );
    });
});
