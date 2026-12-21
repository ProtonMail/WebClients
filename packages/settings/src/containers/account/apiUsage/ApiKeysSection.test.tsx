import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import { useOrganization } from '@proton/account/organization/hooks';
import { useLumoPlanState } from '@proton/lumo-plans/useLumoPlanState';
import type { PersonalAccessToken } from '@proton/lumo-usage/personalAccessToken';
import { usePersonalAccessTokens } from '@proton/lumo-usage/usePersonalAccessTokens';
import { APPS } from '@proton/shared/lib/constants';

import ApiKeysSection from './ApiKeysSection';

vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: vi.fn() }));
vi.mock('@proton/lumo-plans/useLumoPlanState', () => ({ useLumoPlanState: vi.fn() }));
vi.mock('@proton/lumo-usage/usePersonalAccessTokens', () => ({ usePersonalAccessTokens: vi.fn() }));
vi.mock('./CreateApiKeyModal', () => ({ default: () => <div>Create modal</div> }));

const inDays = (days: number) => Math.floor(Date.now() / 1000) + days * 24 * 60 * 60;

const token = (overrides: Partial<PersonalAccessToken> = {}): PersonalAccessToken => ({
    PersonalAccessTokenID: 'token-1',
    Name: 'My script',
    PersonalAccessTokenKey: 'key',
    ExpireTime: inDays(90),
    CreateTime: inDays(-1),
    ModifyTime: 0,
    TokenMask: 0,
    ...overrides,
});

const setup = ({
    tokens = [token()],
    hasLumoPlus = true,
    creationDisabled = false,
}: { tokens?: PersonalAccessToken[]; hasLumoPlus?: boolean; creationDisabled?: boolean } = {}) => {
    const deleteToken = vi.fn().mockResolvedValue(undefined);
    vi.mocked(useOrganization).mockReturnValue([
        { Settings: { PersonalAccessTokenCreationDisabled: creationDisabled } },
        false,
    ] as any);
    vi.mocked(useLumoPlanState).mockReturnValue({ user: {}, state: { hasLumoPlus } } as any);
    vi.mocked(usePersonalAccessTokens).mockReturnValue({
        tokens,
        isLoading: false,
        deletingIds: new Set(),
        deleteToken,
        reload: vi.fn(),
    });
    render(<ApiKeysSection app={APPS.PROTONLUMO} isOrganizationAdmin={false} />);
    return { deleteToken };
};

describe('ApiKeysSection', () => {
    it('lists the keys with their status', () => {
        setup({ tokens: [token(), token({ PersonalAccessTokenID: 'old', Name: 'Old', ExpireTime: inDays(-3) })] });

        expect(screen.getByText('My script')).toBeInTheDocument();
        expect(screen.getByText('Active')).toBeInTheDocument();
        expect(screen.getByText('Expired')).toBeInTheDocument();
    });

    it('opens the creation modal', () => {
        setup();

        fireEvent.click(screen.getByRole('button', { name: 'Create API key' }));

        expect(screen.getByText('Create modal')).toBeInTheDocument();
    });

    it('deletes a key only once confirmed', async () => {
        const { deleteToken } = setup();

        fireEvent.click(screen.getByRole('button', { name: 'Delete My script' }));
        expect(deleteToken).not.toHaveBeenCalled();
        fireEvent.click(await screen.findByRole('button', { name: 'Delete key' }));

        await waitFor(() => expect(deleteToken).toHaveBeenCalledWith('token-1'));
    });

    it("can't create keys without a Lumo seat, and says why", () => {
        setup({ hasLumoPlus: false, tokens: [] });

        expect(screen.queryByRole('button', { name: 'Create API key' })).not.toBeInTheDocument();
        expect(screen.getByText(/assign you a Lumo seat/)).toBeInTheDocument();
        expect(screen.getByText('No API keys yet')).toBeInTheDocument();
    });

    it("can't create keys when the organization turned it off", () => {
        setup({ creationDisabled: true });

        expect(screen.queryByRole('button', { name: 'Create API key' })).not.toBeInTheDocument();
        expect(screen.getByText(/turned off API key creation/)).toBeInTheDocument();
    });
});
