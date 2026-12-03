import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useOrganization } from '@proton/account/organization/hooks';
import { useApi } from '@proton/app-context/useApi';

import { type PersonalAccessToken, deletePersonalAccessTokenRequest } from '../../remote/personalAccessToken';
import ApiKeysPanel from './ApiKeysPanel';

vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification: vi.fn() }) }));
vi.mock('@proton/account/organization/hooks');
vi.mock('../../hooks/useLumoPlan', () => ({ useLumoPlan: () => ({ hasLumoPlus: true }) }));
vi.mock('../../hooks/usePersonalAccessTokenUsage', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useAllPersonalAccessTokensUsage: () => ({ byId: {} }),
}));
vi.mock('./ApiKeyUsageCharts', () => ({ UsageSparklineCompact: () => null, ApiKeyUsageExpanded: () => null }));

const token: PersonalAccessToken = {
    PersonalAccessTokenID: 'token-1',
    Name: 'My script',
    PersonalAccessTokenKey: 'key',
    ExpireTime: Math.floor(Date.now() / 1000) + 90 * 24 * 60 * 60,
    CreateTime: 0,
    ModifyTime: 0,
    TokenMask: 0,
};

const setup = (organization: [unknown, boolean] = [undefined, false]) => {
    const api = vi
        .fn()
        .mockImplementation(({ method }: { method: string }) =>
            Promise.resolve(
                method === 'get'
                    ? { PersonalAccessTokens: { PersonalAccessTokens: [token], Total: 1 } }
                    : { Code: 1000 }
            )
        );
    (useApi as Mock).mockReturnValue(api);
    (useOrganization as Mock).mockReturnValue(organization);
    render(<ApiKeysPanel />);
    return api;
};

const deleteCalls = (api: Mock) => api.mock.calls.filter(([request]) => request.method === 'delete');
const creationDisabledNotice = 'Your organization has turned off API key creation. Contact your administrator.';

describe('ApiKeysPanel', () => {
    it('asks for confirmation before deleting a key', async () => {
        const api = setup();

        fireEvent.click(await screen.findByLabelText('Delete My script'));

        expect(deleteCalls(api)).toHaveLength(0);
        expect(await screen.findByText('Delete API key?')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Delete key' }));

        await waitFor(() => expect(deleteCalls(api)).toEqual([[deletePersonalAccessTokenRequest('token-1')]]));
    });

    it('lets a personal user create a key', async () => {
        setup();

        expect(await screen.findByText('New key')).toBeInTheDocument();
        expect(screen.queryByText(creationDisabledNotice)).not.toBeInTheDocument();
    });

    it('hides key creation while the organization loads', async () => {
        setup([undefined, true]);

        expect(await screen.findByText('My script')).toBeInTheDocument();
        expect(screen.queryByText('New key')).not.toBeInTheDocument();
    });

    it('explains that the organization turned off key creation and keeps existing keys', async () => {
        setup([{ Settings: { PersonalAccessTokenCreationDisabled: true } }, false]);

        expect(await screen.findByText(creationDisabledNotice)).toBeInTheDocument();
        expect(screen.getByText('My script')).toBeInTheDocument();
        expect(screen.queryByText('New key')).not.toBeInTheDocument();
    });
});
