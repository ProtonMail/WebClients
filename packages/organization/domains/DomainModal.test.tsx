import { fireEvent, screen, waitFor } from '@testing-library/react';

import { renderWithProviders } from '@proton/components/containers/contacts/tests/vitest/render';
import type { DomainLookup } from '@proton/shared/lib/domains/domainStepModel';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DKIM_STATE, VERIFY_STATE } from '@proton/shared/lib/interfaces/Domain';
import { addApiMock, apiMock, clearApiMocks } from '@proton/test-api/vitest/api';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import DomainModal from './DomainModal';

vi.mock('@proton/account/domains/hooks', () => ({
    useCustomDomains: () => [undefined, true],
}));

const domain = {
    ID: 'domain-id',
    DomainName: 'mail.example.com',
    VerifyCode: 'protonmail-verification=code',
    VerifyState: VERIFY_STATE.VERIFY_STATE_GOOD,
    DKIM: {
        State: DKIM_STATE.DKIM_STATE_DEFAULT,
        Config: [{ Hostname: 'protonmail._domainkey', CNAME: 'dkim.example.net.', Key: null }],
    },
} as unknown as Domain;

const apexDomain = { ...domain, ID: 'apex-domain-id', DomainName: 'example.com' } as Domain;

const lookup: DomainLookup = {
    Verify: [],
    Mx: [],
    Spf: [],
    Dmarc: [],
    Dkim: {},
    Registrar: null,
    ZoneManager: { Key: 'ovh', Name: 'OVH' },
};

const getLookupCalls = (domainID: string) => {
    return apiMock.mock.calls.filter(([{ url }]) => {
        return url === `domains/${domainID}/lookup`;
    });
};

afterEach(() => {
    clearApiMocks();
});

describe('DomainModal DNS records', () => {
    beforeEach(() => {
        mockUseFlag(false);
    });

    it.each([
        ['Verify', 'mail'],
        ['DKIM', 'protonmail._domainkey.mail'],
        ['DMARC', '_dmarc.mail'],
    ])('shows the %s step hostname built for the domain subdomain', (step, hostname) => {
        renderWithProviders(<DomainModal open domain={domain} />);

        fireEvent.click(screen.getByTitle(step));

        expect(screen.getByText(hostname)).toBeInTheDocument();
    });
});

describe('DomainModal DNS lookup', () => {
    it('makes no lookup call when the flag is off', () => {
        mockUseFlag(false);

        renderWithProviders(<DomainModal open domain={domain} />);

        expect(getLookupCalls(domain.ID)).toHaveLength(0);
    });

    it('looks up the domain when the flag is on', () => {
        mockUseFlag(true);

        renderWithProviders(<DomainModal open domain={domain} />);

        expect(getLookupCalls(domain.ID)).toHaveLength(1);
    });

    it('applies the zone manager found by the lookup to the host names', async () => {
        mockUseFlag(true);
        addApiMock(`domains/${apexDomain.ID}/lookup`, () => lookup);

        renderWithProviders(<DomainModal open domain={apexDomain} />);
        fireEvent.click(screen.getByTitle('Verify'));

        expect(await screen.findByText('Leave field blank')).toBeInTheDocument();
    });

    it('looks up silently and keeps the default host names when the lookup fails', async () => {
        mockUseFlag(true);
        addApiMock(`domains/${apexDomain.ID}/lookup`, () => Promise.reject(new Error('lookup failed')));

        renderWithProviders(<DomainModal open domain={apexDomain} />);
        fireEvent.click(screen.getByTitle('Verify'));

        await waitFor(() => {
            expect(getLookupCalls(apexDomain.ID)).toHaveLength(1);
        });
        expect(getLookupCalls(apexDomain.ID)[0][0]).toMatchObject({ silence: true });
        expect(screen.getByText('@')).toBeInTheDocument();
    });

    it('looks up the domain again after the Verify step syncs it', async () => {
        mockUseFlag(true);
        const unverifiedDomain = { ...domain, VerifyState: VERIFY_STATE.VERIFY_STATE_DEFAULT };
        addApiMock(`domains/${domain.ID}`, () => ({ Domain: domain }));

        renderWithProviders(<DomainModal open domain={unverifiedDomain} />);
        fireEvent.click(screen.getByTitle('Verify'));
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));

        await waitFor(() => {
            expect(getLookupCalls(domain.ID)).toHaveLength(2);
        });
    });
});
