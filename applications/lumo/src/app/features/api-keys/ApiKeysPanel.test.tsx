import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useOrganization } from '@proton/account/organization/hooks';
import { useApi } from '@proton/app-context/useApi';
import { type PersonalAccessToken, deletePersonalAccessTokenRequest } from '@proton/lumo-usage/personalAccessToken';

import { useLumoPlan } from '../../hooks/useLumoPlan';
import ApiKeysPanel from './ApiKeysPanel';

const createNotification = vi.fn();
vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
vi.mock('@proton/account/organization/hooks');
vi.mock('../../hooks/useLumoPlan', () => ({ useLumoPlan: vi.fn() }));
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

const setup = ({
    organization = [undefined, false],
    isOrgAdmin = false,
    hasLumoPlus = true,
    tokens = [token],
    deleteResponse = () => Promise.resolve({ Code: 1000 }),
}: {
    organization?: [unknown, boolean];
    isOrgAdmin?: boolean;
    hasLumoPlus?: boolean;
    tokens?: PersonalAccessToken[];
    deleteResponse?: () => Promise<unknown>;
} = {}) => {
    const api = vi
        .fn()
        .mockImplementation(({ method }: { method: string }) =>
            method === 'get'
                ? Promise.resolve({ PersonalAccessTokens: { PersonalAccessTokens: tokens, Total: tokens.length } })
                : deleteResponse()
        );
    (useApi as Mock).mockReturnValue(api);
    (useOrganization as Mock).mockReturnValue(organization);
    (useLumoPlan as Mock).mockReturnValue({ hasLumoPlus, isOrgAdmin });
    render(<ApiKeysPanel />);
    return api;
};

const deleteCalls = (api: Mock) => api.mock.calls.filter(([request]) => request.method === 'delete');
const confirmDelete = async (name: string) => {
    fireEvent.click(await screen.findByLabelText(`Delete ${name}`));
    fireEvent.click(await screen.findByRole('button', { name: 'Delete key' }));
};
const creationDisabledNotice = 'Your organization has turned off API key creation. Contact your administrator.';

describe('ApiKeysPanel', () => {
    beforeEach(() => {
        createNotification.mockClear();
    });

    it('asks for confirmation before deleting a key', async () => {
        const api = setup();

        fireEvent.click(await screen.findByLabelText('Delete My script'));

        expect(deleteCalls(api)).toHaveLength(0);
        expect(await screen.findByText('Delete API key?')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Delete key' }));

        await waitFor(() =>
            expect(deleteCalls(api)).toEqual([[{ ...deletePersonalAccessTokenRequest('token-1'), silence: [404] }]])
        );
    });

    it('lets a user without a seat revoke their keys but not create new ones', async () => {
        const api = setup({ hasLumoPlus: false });

        await confirmDelete('My script');

        await waitFor(() => expect(deleteCalls(api)).toHaveLength(1));
        expect(
            screen.getByText('Ask your organization administrator to assign you a Lumo seat to create API keys.')
        ).toBeInTheDocument();
        expect(screen.queryByRole('button', { name: 'New key' })).not.toBeInTheDocument();
    });

    it('tells an admin without a seat to assign one', async () => {
        setup({ hasLumoPlus: false, isOrgAdmin: true });

        expect(await screen.findByText('Assign a Lumo seat to create a personal API key.')).toBeInTheDocument();
    });

    it.each([
        ['the API not-found body', { Code: 404, Error: 'Personal access token not found' }],
        ['an empty body', {}],
    ])('removes a key that was already deleted elsewhere without an error, with %s', async (_, data) => {
        setup({ deleteResponse: () => Promise.reject({ status: 404, data }) });

        await confirmDelete('My script');

        await waitFor(() => expect(screen.queryByText('My script')).not.toBeInTheDocument());
        expect(createNotification).not.toHaveBeenCalledWith(expect.objectContaining({ type: 'error' }));
    });

    it('keeps the key and reports other delete errors', async () => {
        setup({ deleteResponse: () => Promise.reject({ status: 500, data: { Code: 500, Error: 'Server error' } }) });

        await confirmDelete('My script');

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Failed to delete API key' })
        );
        expect(screen.getByText('My script')).toBeInTheDocument();
    });

    it('lists the newest key first', async () => {
        setup({ tokens: [token, { ...token, PersonalAccessTokenID: 'token-2', Name: 'Newer script', CreateTime: 2 }] });

        await screen.findByText('Newer script');

        expect(screen.getAllByLabelText(/^Delete /).map((button) => button.getAttribute('aria-label'))).toEqual([
            'Delete Newer script',
            'Delete My script',
        ]);
    });

    it('lets a personal user create a key', async () => {
        setup();

        expect(await screen.findByText('New key')).toBeInTheDocument();
        expect(screen.queryByText(creationDisabledNotice)).not.toBeInTheDocument();
    });

    it('hides key creation while the organization loads', async () => {
        setup({ organization: [undefined, true] });

        expect(await screen.findByText('My script')).toBeInTheDocument();
        expect(screen.queryByText('New key')).not.toBeInTheDocument();
    });

    it('explains that the organization turned off key creation and keeps existing keys', async () => {
        setup({ organization: [{ Settings: { PersonalAccessTokenCreationDisabled: true } }, false] });

        expect(await screen.findByText(creationDisabledNotice)).toBeInTheDocument();
        expect(screen.getByText('My script')).toBeInTheDocument();
        expect(screen.queryByText('New key')).not.toBeInTheDocument();
    });

    it('tells an admin that key creation is off without inviting them to create a key', async () => {
        setup({
            organization: [{ Settings: { PersonalAccessTokenCreationDisabled: true } }, false],
            isOrgAdmin: true,
            tokens: [],
        });

        expect(await screen.findByText('No API keys yet')).toBeInTheDocument();
        expect(screen.getByText('API key creation is turned off for your organization.')).toBeInTheDocument();
        expect(screen.queryByText(creationDisabledNotice)).not.toBeInTheDocument();
        expect(screen.queryByText(/Create a key to integrate/)).not.toBeInTheDocument();
    });
});
