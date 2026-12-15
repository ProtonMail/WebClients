import { screen } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/containers/contacts/tests/vitest/render';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DOMAIN_TYPE } from '@proton/shared/lib/interfaces/Domain';

import DeleteDomainModal from './DeleteDomainModal';

const render = (domain: Pick<Domain, 'DomainName' | 'Type'>) =>
    renderWithProviders(<DeleteDomainModal open domain={domain as Domain} onClose={vi.fn()} />);

describe('DeleteDomainModal', () => {
    it('warns that a Proton subdomain may not be reclaimable right away', () => {
        render({ DomainName: 'acme.onproton.me', Type: DOMAIN_TYPE.PROTON_SUB });

        expect(screen.getByText('Delete subdomain?')).toBeInTheDocument();
        expect(screen.getByText(/if you delete this subdomain/)).toBeInTheDocument();
        expect(screen.getByText('acme.onproton.me')).toBeInTheDocument();
        expect(screen.getByText('It may take some time before you can reclaim this subdomain.')).toBeInTheDocument();
    });

    it('keeps the prompt for a custom domain unchanged', () => {
        render({ DomainName: 'acme.com', Type: DOMAIN_TYPE.CUSTOM });

        expect(screen.getByText('Delete domain?')).toBeInTheDocument();
        expect(screen.getByText(/if you delete this domain/)).toBeInTheDocument();
        expect(screen.queryByText(/reclaim this subdomain/)).not.toBeInTheDocument();
    });
});
