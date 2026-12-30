import { fireEvent, render, screen } from '@testing-library/react';

import { hasInboxDesktopFeature } from '@proton/desktop/ipcHelpers';

import { InboxDesktopFreeTrialOnboardingModal } from './InboxDesktopFreeTrialOnboardingModal';

const startFreeTrial = vi.hoisted(() => vi.fn());
vi.mock('./useInboxFreeTrial', () => ({ default: () => ({ startFreeTrial }) }));
vi.mock('../../../hooks/useAuthentication', () => ({ default: () => ({ mode: 'sso' }) }));
vi.mock('@proton/desktop/ipcHelpers', () => ({ hasInboxDesktopFeature: vi.fn() }));
const sessions = vi.hoisted(() => vi.fn());
vi.mock('@proton/account/accountSessions/hooks', () => ({ useAccountSessions: sessions }));

const renderTrial = (...otherAccounts: string[]) => {
    const value = ['current', ...otherAccounts].map((name, LocalID) => ({
        remote: { LocalID, DisplayName: name, PrimaryEmail: `${name}@example.test`, AccessType: 0 },
    }));
    sessions.mockReturnValue({ hasList: value.length > 1, state: { value } });
    const onClose = vi.fn();
    render(<InboxDesktopFreeTrialOnboardingModal open onClose={onClose} />);
    return onClose;
};

describe('Inbox Desktop trial onboarding', () => {
    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(hasInboxDesktopFeature).mockImplementation((feature) => feature === 'MultiAccount');
    });

    it('shows only the trial and upgrade actions for a single account', () => {
        renderTrial();
        expect(screen.queryByRole('link')).toBeNull();
        expect(screen.queryByText('Switch account')).toBeNull();
        expect(screen.getByRole('button', { name: 'Upgrade now' })).toBeEnabled();
    });

    it('links directly to the only other Mail session', () => {
        renderTrial('other');
        expect(screen.getByRole('link', { name: 'Switch to other@example.test' })).toHaveAttribute('href', '/u/1');
        expect(screen.queryByText('Switch account')).toBeNull();
    });

    it('lists only the other Mail sessions without accepting or dismissing the trial', async () => {
        const onClose = renderTrial('work', 'personal');
        fireEvent.click(screen.getByText('Switch account'));
        const links = await screen.findAllByRole('link');
        expect(links.map((link) => link.getAttribute('href'))).toEqual(['/u/1', '/u/2']);
        expect(links[0]).toHaveTextContent('work@example.test');
        expect(links[1]).toHaveTextContent('personal@example.test');
        expect(screen.queryByTestId('sessions:other-accounts:more')).toBeNull();
        expect(startFreeTrial).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();
    });

    it('starts the trial only on explicit acceptance', () => {
        const onClose = renderTrial();
        const start = screen.getByRole('button', { name: 'Start free trial' });
        fireEvent.keyDown(start, { key: 'Escape' });
        expect(startFreeTrial).not.toHaveBeenCalled();
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.click(start);
        expect(startFreeTrial).toHaveBeenCalledOnce();
        expect(onClose).toHaveBeenCalledOnce();
    });

    it('hides the switch action on clients without multi-account support', () => {
        vi.mocked(hasInboxDesktopFeature).mockReturnValue(false);
        renderTrial('work', 'personal');
        expect(screen.queryByRole('button', { name: 'Switch account' })).toBeNull();
        expect(screen.getByRole('button', { name: 'Start free trial' })).toBeEnabled();
    });
});
