import { Router } from 'react-router-dom';

import { render, screen } from '@testing-library/react';
import { createMemoryHistory } from 'history';

import PostQuantumKeysOptInSection from './PostQuantumKeysOptInSection';
import { usePostQuantumOptInAvailability } from './usePostQuantumOptInAvailability';

vi.mock('@proton/account/addressKeys/hooks', () => ({ useAddressesKeys: () => [[], false] }));
vi.mock('@proton/account/userKeys/hooks', () => ({ useUserKeys: () => [[], false] }));
vi.mock('@proton/account/userSettings/hooks', () => ({ useUserSettings: () => [{ Flags: {} }] }));
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('./usePostQuantumOptInAvailability', () => ({ usePostQuantumOptInAvailability: vi.fn() }));
vi.mock('./PostQuantumOptInModal', () => ({
    default: ({ withLoadingWhileInProgress }: { withLoadingWhileInProgress: unknown }) => (
        <dialog open aria-label="Post-quantum opt-in">
            {typeof withLoadingWhileInProgress === 'function' && 'Ready to opt in'}
        </dialog>
    ),
}));

const renderFromSpotlight = () => {
    const history = createMemoryHistory({
        initialEntries: ['/encryption-keys?source=mail&action=enable-post-quantum-protection#pqc-optin'],
    });
    const section = () => (
        <Router history={history}>
            <PostQuantumKeysOptInSection />
        </Router>
    );
    return { ...render(section()), history, section };
};

it('waits for eligibility before opening the release opt-in modal and clearing the action', () => {
    vi.mocked(usePostQuantumOptInAvailability).mockReturnValue({ loading: true, canOptIn: false });
    const { history, rerender, section } = renderFromSpotlight();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(new URLSearchParams(history.location.search).has('action')).toBe(true);

    vi.mocked(usePostQuantumOptInAvailability).mockReturnValue({ loading: false, canOptIn: true });
    rerender(section());

    expect(screen.getByRole('dialog', { name: 'Post-quantum opt-in' })).toHaveTextContent('Ready to opt in');
    expect(history.location.search).toBe('?source=mail');
    expect(history.location.hash).toBe('#pqc-optin');
});

it('clears the action without opening the modal when the user cannot opt in', () => {
    vi.mocked(usePostQuantumOptInAvailability).mockReturnValue({ loading: false, canOptIn: false });
    const { history } = renderFromSpotlight();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(history.location.search).toBe('?source=mail');
});
