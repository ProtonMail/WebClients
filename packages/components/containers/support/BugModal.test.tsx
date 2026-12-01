import { MemoryRouter } from 'react-router-dom';

import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import BugModal from './BugModal';

vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useConfig');
vi.mock('@proton/unleash/useFlag');
vi.mock('@proton/app-context/useNotifications', () => ({
    useNotifications: () => ({ createNotification: vi.fn() }),
}));

const DISCLAIMER = /Our AI assistant may collect information/;

const mockApi = vi.fn().mockResolvedValue({});

const setup = ({
    appName,
    enabledFlags,
    isPaidUser = true,
}: {
    appName: APP_NAMES;
    enabledFlags: string[];
    isPaidUser?: boolean;
}) => {
    vi.mocked(useApi).mockReturnValue(mockApi);
    vi.mocked(useConfig).mockReturnValue({ APP_NAME: appName, APP_VERSION: '5.0.0', CLIENT_TYPE: 1 } as any);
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

describe('BugModal AI agent consent', () => {
    beforeEach(() => {
        mockApi.mockClear();
    });

    it('shows the disclaimer and sends consent in Mail when the AI agent flag is on', async () => {
        setup({ appName: APPS.PROTONMAIL, enabledFlags: ['SupportTicketAIAgent'] });

        expect(screen.getByText(DISCLAIMER)).toBeInTheDocument();
        expect(await submitReport()).toHaveProperty('AIAgentConsent', true);
    });

    it('sends no consent key in Mail when the AI agent flag is off', async () => {
        setup({ appName: APPS.PROTONMAIL, enabledFlags: [] });

        expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });

    it('sends no consent key outside Mail even with the AI agent flag on', async () => {
        setup({ appName: APPS.PROTONCALENDAR, enabledFlags: ['SupportTicketAIAgent', 'SupportTicketAIAgentOptOut'] });

        expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });

    it('sends consent when the opt-out toggle is left on', async () => {
        setup({ appName: APPS.PROTONMAIL, enabledFlags: ['SupportTicketAIAgent', 'SupportTicketAIAgentOptOut'] });

        expect(await submitReport()).toHaveProperty('AIAgentConsent', true);
    });

    it('sends no consent key when the user switches the opt-out toggle off', async () => {
        setup({ appName: APPS.PROTONMAIL, enabledFlags: ['SupportTicketAIAgent', 'SupportTicketAIAgentOptOut'] });

        fireEvent.click(screen.getByLabelText('Let our AI help with this request'));

        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });

    it('sends no consent key for a free user in Mail even with both flags on', async () => {
        setup({
            appName: APPS.PROTONMAIL,
            enabledFlags: ['SupportTicketAIAgent', 'SupportTicketAIAgentOptOut'],
            isPaidUser: false,
        });

        expect(screen.queryByText(DISCLAIMER)).not.toBeInTheDocument();
        expect(screen.queryByLabelText('Let our AI help with this request')).not.toBeInTheDocument();
        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });

    it('ignores the opt-out flag when the AI agent flag is off', async () => {
        setup({ appName: APPS.PROTONMAIL, enabledFlags: ['SupportTicketAIAgentOptOut'] });

        expect(screen.queryByLabelText('Let our AI help with this request')).not.toBeInTheDocument();
        expect(await submitReport()).not.toHaveProperty('AIAgentConsent');
    });
});
