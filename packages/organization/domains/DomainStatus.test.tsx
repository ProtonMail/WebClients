import { render, screen } from '@testing-library/react';

import type { DomainAddress } from '@proton/shared/lib/interfaces/Address';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import {
    DKIM_STATE,
    DMARC_STATE,
    DOMAIN_STATE,
    DOMAIN_TYPE,
    MX_STATE,
    SPF_STATE,
    VERIFY_STATE,
} from '@proton/shared/lib/interfaces/Domain';

import DomainStatus from './DomainStatus';

const baseDomain = {
    ID: 'domain-id',
    DomainName: 'example.com',
    State: DOMAIN_STATE.DOMAIN_STATE_VERIFIED,
    VerifyState: VERIFY_STATE.VERIFY_STATE_GOOD,
    MxState: MX_STATE.MX_STATE_DEFAULT,
    SpfState: SPF_STATE.SPF_STATE_DEFAULT,
    DmarcState: DMARC_STATE.DMARC_STATE_DEFAULT,
    DKIM: { State: DKIM_STATE.DKIM_STATE_DEFAULT, Config: [] },
} as unknown as Domain;

const customDomain = { ...baseDomain, Type: DOMAIN_TYPE.CUSTOM } as Domain;
const protonSubdomain = { ...baseDomain, DomainName: 'acme.onproton.me', Type: DOMAIN_TYPE.PROTON_SUB } as Domain;

const addresses = (count: number) => Array.from({ length: count }, () => ({ CatchAll: false }) as DomainAddress);

describe('DomainStatus', () => {
    it('shows the record badges for a domain the organization owns', () => {
        render(<DomainStatus domain={customDomain} domainAddresses={addresses(1)} />);

        ['Verified', '1 address', 'MX', 'SPF', 'DKIM', 'DMARC', 'CATCH-ALL'].forEach((text) => {
            expect(screen.getByText(text)).toBeInTheDocument();
        });
        expect(screen.queryByText(/DNS managed by/)).not.toBeInTheDocument();
    });

    it('replaces the record badges of a Proton subdomain with one saying Proton manages its DNS', () => {
        render(<DomainStatus domain={protonSubdomain} domainAddresses={addresses(1)} />);

        expect(screen.getByText('DNS managed by Proton')).toBeInTheDocument();
        ['MX', 'SPF', 'DKIM', 'DMARC'].forEach((text) => {
            expect(screen.queryByText(text)).not.toBeInTheDocument();
        });
        expect(screen.getByText('Verified')).toBeInTheDocument();
        expect(screen.getByText('CATCH-ALL')).toBeInTheDocument();
    });

    it('does not warn about the missing addresses of a new Proton subdomain', () => {
        render(<DomainStatus domain={protonSubdomain} domainAddresses={[]} />);

        // A subdomain is usable from the moment it is claimed: no addresses yet is not an error.
        expect(screen.getByText('0 addresses').className).not.toContain('danger');
    });

    it('still warns about the missing addresses of a domain the organization owns', () => {
        render(<DomainStatus domain={customDomain} domainAddresses={[]} />);

        expect(screen.getByText('0 addresses').className).toContain('danger');
    });
});
