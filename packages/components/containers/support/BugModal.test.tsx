import { MemoryRouter } from 'react-router-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import { APPS } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import BugModal from './BugModal';

vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useConfig');
vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));

const DISCLAIMER = /an AI assistant might ask you for more information/;
const TOGGLE_LABEL = 'Let our AI help with this request';

const mockApi = vi.fn().mockResolvedValue({});

const setup = ({ enabledFlags, isPaidUser = true }: { enabledFlags: string[]; isPaidUser?: boolean }) => {
    vi.mocked(useApi).mockReturnValue(mockApi);
    vi.mocked(useConfig).mockReturnValue({
        APP_NAME: APPS.PROTONCALENDAR,
        APP_VERSION: '5.0.0',
        CLIENT_TYPE: 1,
    } as any);
    vi.mocked(useFlag).mockImplementation((flag) => enabledFlags.includes(flag));

    render(
        <MemoryRouter>
            <BugModal
                open
                username="user"
                email="user@example.com"
                isPaidUser={isPaidUser}
                onClose={vi.fn()}
                onExit={vi.fn()}
            />
        </MemoryRouter>
    );
};

const submitReport = async () => {
    fireEvent.change(screen.getByLabelText('What happened?'), { target: { value: 'Something broke' } });
    fireEvent.click(screen.getByRole('button', { name: 'Submit' }));
    await waitFor(() => expect(mockApi).toHaveBeenCalledTimes(1));
    return mockApi.mock.calls[0][0].data;
};

const expectNoConsentUI = () => {
    expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
    expect(screen.queryByLabelText(TOGGLE_LABEL)).not.toBeInTheDocument();
};

describe('BugModal AI agent consent', () => {
    beforeEach(() => {
        mockApi.mockClear();
    });

    it('sends consent without showing the disclaimer when only the AI agent flag is on', async () => {
        setup({ enabledFlags: ['SupportTicketAIAgent'] });

        expectNoConsentUI();
        expect(await submitReport()).toHaveProperty('AIAgentConsent', true);
    });

    it('sends no consent key when the AI agent flag is off', async () => {
        setup({ enabledFlags: [] });

        expectNoConsentUI();
        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });

    it('shows the disclaimer and toggle outside Mail and sends consent when the toggle is left on', async () => {
        setup({ enabledFlags: ['SupportTicketAIAgent', 'SupportTicketAIAgentOptOut'] });

        expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
        expect(screen.getByLabelText(TOGGLE_LABEL)).toBeChecked();
        expect(await submitReport()).toHaveProperty('AIAgentConsent', true);
    });

    it('sends no consent key when the user switches the opt-out toggle off', async () => {
        setup({ enabledFlags: ['SupportTicketAIAgent', 'SupportTicketAIAgentOptOut'] });

        fireEvent.click(screen.getByLabelText(TOGGLE_LABEL));

        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });

    it('sends no consent key for a free user even with both flags on', async () => {
        setup({ enabledFlags: ['SupportTicketAIAgent', 'SupportTicketAIAgentOptOut'], isPaidUser: false });

        expectNoConsentUI();
        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });

    it('ignores the opt-out flag when the AI agent flag is off', async () => {
        setup({ enabledFlags: ['SupportTicketAIAgentOptOut'] });

        expectNoConsentUI();
        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });
});
