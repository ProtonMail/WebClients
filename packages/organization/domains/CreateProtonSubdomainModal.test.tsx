import { fireEvent, screen } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/containers/contacts/tests/vitest/render';

import CreateProtonSubdomainModal from './CreateProtonSubdomainModal';

const buildClaim = () => ({
    apex: 'onproton.me',
    loadingApex: false,
    apexError: false,
    step: 'create' as 'create' | 'confirm' | 'success',
    name: '',
    label: '',
    setName: vi.fn(),
    nameError: '',
    organizationError: '',
    loading: false,
    canSubmit: false,
    submitName: vi.fn(),
    confirm: vi.fn(),
    back: vi.fn(),
});

let mockClaim = buildClaim();

vi.mock('@proton/components/containers/organization/protonSubdomain/useProtonSubdomainClaim', () => ({
    default: () => mockClaim,
}));

const setup = () => {
    const onClose = vi.fn();
    renderWithProviders(<CreateProtonSubdomainModal open onClose={onClose} />);
    return { onClose };
};

describe('CreateProtonSubdomainModal', () => {
    beforeEach(() => {
        mockClaim = buildClaim();
    });

    it('starts on the name form with the apex as the fixed suffix', () => {
        setup();

        expect(screen.getByText('Create your Proton subdomain')).toBeInTheDocument();
        expect(screen.getByText('.onproton.me')).toBeInTheDocument();
        expect(screen.getByRole('button', { name: 'Create subdomain' })).toBeDisabled();
    });

    it('cancels without claiming anything', () => {
        const { onClose } = setup();

        fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

        expect(onClose).toHaveBeenCalledTimes(1);
        expect(mockClaim.submitName).not.toHaveBeenCalled();
    });

    it('submits the name through the shared flow', () => {
        mockClaim = { ...buildClaim(), name: 'acme', label: 'acme', canSubmit: true };
        setup();

        fireEvent.click(screen.getByRole('button', { name: 'Create subdomain' }));

        expect(mockClaim.submitName).toHaveBeenCalledTimes(1);
    });

    it('confirms and goes back without closing the modal', () => {
        mockClaim = { ...buildClaim(), step: 'confirm', name: 'Acme', label: 'acme' };
        const { onClose } = setup();

        expect(screen.getByText('Confirm your subdomain')).toBeInTheDocument();
        expect(screen.getByText('acme')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        expect(mockClaim.back).toHaveBeenCalledTimes(1);
        expect(onClose).not.toHaveBeenCalled();

        fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
        expect(mockClaim.confirm).toHaveBeenCalledTimes(1);
    });

    it('closes from the success screen', () => {
        mockClaim = { ...buildClaim(), step: 'success', label: 'acme' };
        const { onClose } = setup();

        expect(screen.getByText('Your subdomain is ready')).toBeInTheDocument();
        expect(screen.getByText('acme.onproton.me')).toBeInTheDocument();

        fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
        expect(onClose).toHaveBeenCalledTimes(1);
    });

    it('shows an organization-level refusal wherever the admin is', () => {
        mockClaim = { ...buildClaim(), organizationError: 'Number of domains exceeds limit' };
        setup();

        expect(screen.getByText('Number of domains exceeds limit')).toBeInTheDocument();
    });

    it('explains that subdomains are unavailable when the apex cannot be read', () => {
        mockClaim = { ...buildClaim(), apex: '', apexError: true };
        setup();

        expect(screen.getByRole('alert')).toHaveTextContent('Proton subdomains are unavailable right now');
        expect(screen.queryByLabelText('Subdomain name')).not.toBeInTheDocument();
    });
});
