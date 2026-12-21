import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import type { Mock } from 'vitest';

import { useApi } from '@proton/app-context/useApi';

import { CreateKeyForm } from './CreateKeyForm';

const createNotification = vi.fn();
vi.mock('@proton/app-context/useApi');
vi.mock('@proton/app-context/useNotifications', () => ({ useNotifications: () => ({ createNotification }) }));
vi.mock('@proton/account/userKeys/hooks', () => ({
    useGetUserKeys: () => () => Promise.resolve([{ publicKey: {} }]),
}));
vi.mock('@proton/lumo-usage/apiKeysHelpers', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    buildPersonalAccessTokenKey: () => Promise.resolve('encrypted-key'),
}));

const submit = (error: unknown) => {
    const api = vi.fn().mockRejectedValue(error);
    (useApi as Mock).mockReturnValue(api);
    render(<CreateKeyForm onCancel={vi.fn()} onCreated={vi.fn()} />);
    fireEvent.change(screen.getByLabelText('Key name'), { target: { value: 'My script' } });
    fireEvent.click(screen.getByText('Create key'));
    return api;
};

describe('CreateKeyForm', () => {
    beforeEach(() => {
        createNotification.mockClear();
    });

    it('shows the server error once', async () => {
        const api = submit({ data: { Error: 'Not available for your plan' } });

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Not available for your plan' })
        );
        expect(createNotification).toHaveBeenCalledTimes(1);
        expect(api).toHaveBeenCalledWith(expect.objectContaining({ method: 'post', silence: true }));
    });

    it('falls back to a generic error without a server message', async () => {
        submit(new Error('crypto failed'));

        await waitFor(() =>
            expect(createNotification).toHaveBeenCalledWith({ type: 'error', text: 'Failed to create API key' })
        );
        expect(createNotification).toHaveBeenCalledTimes(1);
    });

    it('creates the key when the name field is submitted with Enter', async () => {
        (useApi as Mock).mockReturnValue(vi.fn().mockResolvedValue({ PersonalAccessToken: { Token: 'secret-token' } }));
        const onCreated = vi.fn();
        render(<CreateKeyForm onCancel={vi.fn()} onCreated={onCreated} />);
        const nameField = screen.getByLabelText('Key name');
        fireEvent.change(nameField, { target: { value: 'My script' } });

        fireEvent.submit(nameField);

        await waitFor(() => expect(onCreated).toHaveBeenCalledWith('secret-token'));
    });
});
