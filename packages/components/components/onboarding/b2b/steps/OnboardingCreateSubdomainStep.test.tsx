import { fireEvent, screen } from '@testing-library/react';

import { renderWithProviders } from '../../../../containers/contacts/tests/vitest/render';
import OnboardingCreateSubdomainStep from './OnboardingCreateSubdomainStep';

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

vi.mock('../../../../containers/organization/protonSubdomain/useProtonSubdomainClaim', () => ({
    default: () => mockClaim,
}));

const setup = () => {
    const onBack = vi.fn();
    const onNextStep = vi.fn();
    renderWithProviders(<OnboardingCreateSubdomainStep onBack={onBack} onNextStep={onNextStep} />);
    return { onBack, onNextStep };
};

describe('OnboardingCreateSubdomainStep', () => {
    beforeEach(() => {
        mockClaim = buildClaim();
    });

    describe('create', () => {
        it('shows the apex as the fixed suffix and cannot be submitted without a name', () => {
            setup();

            expect(screen.getByText('Create your Proton subdomain')).toBeInTheDocument();
            expect(screen.getByText('.onproton.me')).toBeInTheDocument();
            expect(screen.getByRole('button', { name: 'Create subdomain' })).toBeDisabled();
        });

        it('submits the name through the shared flow', () => {
            mockClaim = { ...buildClaim(), name: 'acme', label: 'acme', canSubmit: true };
            setup();

            fireEvent.click(screen.getByRole('button', { name: 'Create subdomain' }));

            expect(mockClaim.submitName).toHaveBeenCalledTimes(1);
        });

        it('hands what the admin types to the shared flow', () => {
            setup();

            fireEvent.change(screen.getByLabelText('Subdomain name'), { target: { value: 'acme' } });

            expect(mockClaim.setName).toHaveBeenCalledWith('acme');
        });

        it('goes back to the domain question', () => {
            const { onBack } = setup();

            fireEvent.click(screen.getByRole('button', { name: 'Back' }));

            expect(onBack).toHaveBeenCalledTimes(1);
        });

        it('shows the name error under the field', () => {
            mockClaim = {
                ...buildClaim(),
                name: 'acme',
                nameError: 'That subdomain is taken. Choose a different one.',
            };
            setup();

            expect(screen.getAllByText('That subdomain is taken. Choose a different one.').length).toBeGreaterThan(0);
        });

        it('shows an organization-level refusal wherever the admin is', () => {
            mockClaim = { ...buildClaim(), organizationError: 'Number of domains exceeds limit' };
            setup();

            expect(screen.getByText('Number of domains exceeds limit')).toBeInTheDocument();
        });
    });

    describe('confirm', () => {
        beforeEach(() => {
            mockClaim = { ...buildClaim(), step: 'confirm', name: 'Acme', label: 'acme' };
        });

        it('reads back the normalized address and warns that it is permanent', () => {
            setup();

            expect(screen.getByText('Confirm your subdomain')).toBeInTheDocument();
            expect(screen.getByText('acme')).toBeInTheDocument();
            expect(screen.getByText('.onproton.me')).toBeInTheDocument();
            expect(screen.getByText("This name can't be changed later.")).toBeInTheDocument();
        });

        it('claims on confirm', () => {
            setup();

            fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));

            expect(mockClaim.confirm).toHaveBeenCalledTimes(1);
        });

        it('returns to the form with Back, without leaving the step', () => {
            const { onBack } = setup();

            fireEvent.click(screen.getByRole('button', { name: 'Back' }));

            expect(mockClaim.back).toHaveBeenCalledTimes(1);
            expect(onBack).not.toHaveBeenCalled();
        });
    });

    describe('success', () => {
        it('announces the claimed address and continues to the next step', () => {
            mockClaim = { ...buildClaim(), step: 'success', label: 'acme' };
            const { onNextStep } = setup();

            expect(screen.getByText('Your subdomain is ready')).toBeInTheDocument();
            expect(screen.getByText('acme.onproton.me')).toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Continue' }));
            expect(onNextStep).toHaveBeenCalledTimes(1);
        });
    });

    describe('unavailable', () => {
        it('explains that subdomains are unavailable instead of offering a form that cannot work', () => {
            mockClaim = { ...buildClaim(), apex: '', apexError: true };
            const { onBack } = setup();

            expect(screen.getByRole('alert')).toHaveTextContent('Proton subdomains are unavailable right now');
            expect(screen.queryByLabelText('Subdomain name')).not.toBeInTheDocument();

            fireEvent.click(screen.getByRole('button', { name: 'Back' }));
            expect(onBack).toHaveBeenCalledTimes(1);
        });
    });
});
