import { fireEvent, render, screen } from '@testing-library/react';

import { useCreatePersonalAccessToken } from '@proton/lumo-usage/usePersonalAccessTokens';

import CreateApiKeyModal from './CreateApiKeyModal';

vi.mock('@proton/lumo-usage/usePersonalAccessTokens', async (importOriginal) => ({
    ...(await importOriginal<Record<string, unknown>>()),
    useCreatePersonalAccessToken: vi.fn(),
}));

const setup = (createToken: (name: string, days: number) => Promise<string | undefined>) => {
    vi.mocked(useCreatePersonalAccessToken).mockReturnValue(vi.fn(createToken));
    const onCreated = vi.fn();
    render(<CreateApiKeyModal open onClose={vi.fn()} onExit={vi.fn()} onCreated={onCreated} />);
    return { onCreated, createToken: vi.mocked(useCreatePersonalAccessToken).mock.results[0].value };
};

describe('CreateApiKeyModal', () => {
    it('asks for a name before creating anything', () => {
        const { createToken } = setup(() => Promise.resolve('secret'));

        fireEvent.click(screen.getByRole('button', { name: 'Create key' }));

        expect(screen.getByText('Name is required')).toBeInTheDocument();
        expect(createToken).not.toHaveBeenCalled();
    });

    it('shows the new key once it exists', async () => {
        const { createToken, onCreated } = setup(() => Promise.resolve('secret-token'));

        fireEvent.change(screen.getByLabelText('Key name'), { target: { value: 'My script' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create key' }));

        expect(await screen.findByDisplayValue('secret-token')).toBeInTheDocument();
        expect(createToken).toHaveBeenCalledWith('My script', 90);
        expect(onCreated).toHaveBeenCalled();
    });

    it('stays on the form when creating failed', async () => {
        const { onCreated } = setup(() => Promise.resolve(undefined));

        fireEvent.change(screen.getByLabelText('Key name'), { target: { value: 'My script' } });
        fireEvent.click(screen.getByRole('button', { name: 'Create key' }));

        expect(await screen.findByRole('button', { name: 'Create key' })).toBeInTheDocument();
        expect(onCreated).not.toHaveBeenCalled();
    });
});
