import { fireEvent, screen } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/testing/renderWithProviders';

import SetUpDomainBanner from './SetUpDomainBanner';

vi.mock('@proton/account/user/hooks', () => ({ useUser: () => [{ ID: 'user-1' }, false] }));

describe('SetUpDomainBanner', () => {
    beforeEach(() => {
        localStorage.clear();
    });

    it('offers both a domain and a Proton subdomain when the organization can claim one', () => {
        renderWithProviders(<SetUpDomainBanner canUseProtonSubdomain />);

        expect(screen.getByText('Connect a domain or claim a Proton subdomain to add users.')).toBeInTheDocument();
        expect(screen.getByRole('link', { name: 'Set up a domain' })).toHaveAttribute(
            'href',
            expect.stringContaining('/domain-names')
        );
    });

    it('only mentions a domain when Proton subdomains are not offered', () => {
        renderWithProviders(<SetUpDomainBanner canUseProtonSubdomain={false} />);

        expect(screen.getByText('Connect a domain to add users.')).toBeInTheDocument();
    });

    it('stays dismissed once closed', () => {
        const { unmount } = renderWithProviders(<SetUpDomainBanner canUseProtonSubdomain />);

        fireEvent.click(screen.getByRole('button', { name: /close|dismiss/i }));
        expect(screen.queryByText(/to add users\./)).not.toBeInTheDocument();

        unmount();
        renderWithProviders(<SetUpDomainBanner canUseProtonSubdomain />);
        expect(screen.queryByText(/to add users\./)).not.toBeInTheDocument();
    });
});
