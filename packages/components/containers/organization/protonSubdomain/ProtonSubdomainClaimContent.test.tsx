import { screen } from '@testing-library/react';

import { renderWithProviders } from '../../contacts/tests/vitest/render';
import ProtonSubdomainClaimContent, { getProtonSubdomainClaimTitle } from './ProtonSubdomainClaimContent';
import type { ProtonSubdomainClaim } from './useProtonSubdomainClaim';

const buildClaim = (overrides: Partial<ProtonSubdomainClaim> = {}): ProtonSubdomainClaim => ({
    apex: 'onproton.me',
    loadingApex: false,
    apexError: false,
    step: 'create',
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
    ...overrides,
});

const render = (claim: ProtonSubdomainClaim) =>
    renderWithProviders(<ProtonSubdomainClaimContent claim={claim} id="subdomain-name" />);

describe('getProtonSubdomainClaimTitle', () => {
    it.each([
        ['the name form', buildClaim(), 'Create your Proton subdomain'],
        ['the unavailable explanation', buildClaim({ apexError: true }), 'Create your Proton subdomain'],
        ['the confirmation', buildClaim({ step: 'confirm' }), 'Confirm your subdomain'],
        ['the success screen', buildClaim({ step: 'success' }), undefined],
    ])('titles %s', (_case, claim, title) => {
        expect(getProtonSubdomainClaimTitle(claim)).toBe(title);
    });
});

describe('ProtonSubdomainClaimContent', () => {
    it('shows the name form with the apex in the lead-in and as the fixed suffix', () => {
        render(buildClaim());

        expect(screen.getByLabelText('Subdomain name')).toHaveAttribute('id', 'subdomain-name');
        expect(screen.getByText(/@yoursubdomain\.onproton\.me/)).toBeInTheDocument();
        expect(screen.getByText('.onproton.me')).toBeInTheDocument();
    });

    it('shows the normalized name on the confirmation', () => {
        render(buildClaim({ step: 'confirm', name: ' Acme ', label: 'acme' }));

        expect(screen.getByText('acme')).toBeInTheDocument();
        expect(screen.queryByLabelText('Subdomain name')).not.toBeInTheDocument();
    });

    it('shows the claimed subdomain on the success screen', () => {
        render(buildClaim({ step: 'success', label: 'acme' }));

        expect(screen.getByText('Your subdomain is ready')).toBeInTheDocument();
        expect(screen.getByText('acme.onproton.me')).toBeInTheDocument();
    });

    it('explains that subdomains are unavailable instead of showing a form that cannot work', () => {
        render(buildClaim({ apex: '', apexError: true }));

        expect(screen.getByRole('alert')).toHaveTextContent('Proton subdomains are unavailable right now');
        expect(screen.queryByLabelText('Subdomain name')).not.toBeInTheDocument();
    });

    it('shows nothing but a loader while the apex is being read', () => {
        render(buildClaim({ apex: '', loadingApex: true }));

        expect(screen.queryByLabelText('Subdomain name')).not.toBeInTheDocument();
        expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    });

    it('shows an organization-level refusal alongside the current screen', () => {
        render(buildClaim({ step: 'confirm', label: 'acme', organizationError: 'Number of domains exceeds limit' }));

        expect(screen.getByText('acme')).toBeInTheDocument();
        expect(screen.getByText('Number of domains exceeds limit')).toBeInTheDocument();
    });
});
