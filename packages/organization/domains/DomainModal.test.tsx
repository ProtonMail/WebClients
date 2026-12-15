import { fireEvent, screen, waitFor, within } from '@testing-library/react';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { renderWithProviders } from '@proton/components/containers/contacts/tests/vitest/render';
import { TelemetryB2BOnboardingEvents, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import type { DomainLookup } from '@proton/shared/lib/domains/domainStepModel';
import { getZoneManagerDetails } from '@proton/shared/lib/domains/zoneManagerDetails';
import { ZoneManager } from '@proton/shared/lib/domains/zoneManagers';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';
import { getKnowledgeBaseUrl } from '@proton/shared/lib/helpers/url';
import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DKIM_STATE, DOMAIN_TYPE, VERIFY_STATE } from '@proton/shared/lib/interfaces/Domain';
import { addApiMock, addApiResolver, apiMock, clearApiMocks } from '@proton/test-api/vitest/api';
import { mockUseFlag } from '@proton/unleash/testing/mockUseFlag';

import DomainModal from './DomainModal';

vi.mock('@proton/account/domains/hooks', () => ({
    useCustomDomains: () => [undefined, true],
}));

vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementChecksForOrgAndUser: vi.fn(),
}));

vi.mock('@proton/shared/lib/helpers/metrics', () => ({
    sendTelemetryReport: vi.fn(),
}));

const mockB2BOnboardingEntitlement = (hasB2BOnboarding: boolean) => {
    vi.mocked(useEntitlementChecksForOrgAndUser).mockReturnValue([{ hasB2BOnboarding }, false] as unknown as ReturnType<
        typeof useEntitlementChecksForOrgAndUser
    >);
};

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

const findProviderSelect = () => {
    return screen.findByRole('button', { name: /^Domain provider/ });
};

beforeEach(() => {
    mockB2BOnboardingEntitlement(false);
});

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

describe('DomainModal domain provider', () => {
    beforeEach(() => {
        mockUseFlag(true);
    });

    const chooseProvider = async (name: string) => {
        fireEvent.click(await findProviderSelect());
        fireEvent.click(within(screen.getByTestId('select-list')).getByText(name));
    };

    const mockLookupZoneManager = (domainID: string, key: string) => {
        addApiMock(`domains/${domainID}/lookup`, () => {
            return { ...lookup, ZoneManager: { Key: key, Name: key } };
        });
    };

    it('preselects the provider found by the lookup', async () => {
        mockLookupZoneManager(domain.ID, ZoneManager.OVH);

        renderWithProviders(<DomainModal open domain={domain} />);

        expect(await findProviderSelect()).toHaveTextContent('OVH');
    });

    it.each([
        [
            'an unknown provider',
            () => {
                mockLookupZoneManager(domain.ID, 'unknown-provider');
            },
        ],
        [
            'a failed lookup',
            () => {
                addApiMock(`domains/${domain.ID}/lookup`, () => Promise.reject(new Error('lookup failed')));
            },
        ],
    ])('preselects Unknown after %s', async (_, mockLookup) => {
        mockLookup();

        renderWithProviders(<DomainModal open domain={domain} />);

        expect(await findProviderSelect()).toHaveTextContent('Unknown');
    });

    it('applies the chosen provider to the host names, and no override for Other', async () => {
        mockLookupZoneManager(apexDomain.ID, 'unknown-provider');
        renderWithProviders(<DomainModal open domain={apexDomain} />);

        await chooseProvider('OVH');
        fireEvent.click(screen.getByTitle('Verify'));
        expect(screen.getByText('Leave field blank')).toBeInTheDocument();

        fireEvent.click(screen.getByTitle('Domain'));
        await chooseProvider('Other');
        fireEvent.click(screen.getByTitle('Verify'));
        expect(screen.getByText('@')).toBeInTheDocument();
    });

    it('keeps the chosen provider over the lookup that follows the Verify sync', async () => {
        mockLookupZoneManager(apexDomain.ID, ZoneManager.OVH);
        addApiMock(`domains/${apexDomain.ID}`, () => ({ Domain: apexDomain }));
        const unverifiedDomain = { ...apexDomain, VerifyState: VERIFY_STATE.VERIFY_STATE_DEFAULT };
        renderWithProviders(<DomainModal open domain={unverifiedDomain} />);

        expect(await findProviderSelect()).toHaveTextContent('OVH');
        await chooseProvider('Other');
        fireEvent.click(screen.getByTitle('Verify'));
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
        await waitFor(() => {
            expect(getLookupCalls(apexDomain.ID)).toHaveLength(2);
        });

        fireEvent.click(screen.getByTitle('Verify'));
        expect(await screen.findByText('@')).toBeInTheDocument();
        expect(screen.queryByText('Leave field blank')).not.toBeInTheDocument();
    });

    const addDomain = () => {
        addApiMock('domains', () => ({ Domain: domain }), 'post');
        renderWithProviders(<DomainModal open />);
        fireEvent.change(screen.getByLabelText('Domain name'), { target: { value: domain.DomainName } });
        fireEvent.click(screen.getByRole('button', { name: 'Next' }));
    };

    it('stays on the domain step after adding a domain and waits for the lookup to show the provider', async () => {
        const lookupResolver = addApiResolver(`domains/${domain.ID}/lookup`);

        addDomain();

        await waitFor(() => {
            expect(getLookupCalls(domain.ID)).toHaveLength(1);
        });
        expect(screen.getByRole('button', { name: 'Next' })).toBeDisabled();
        expect(await findProviderSelect()).toBeDisabled();

        lookupResolver.resolve({ ...lookup, ZoneManager: { Key: ZoneManager.OVH, Name: 'OVH' } });

        await waitFor(async () => {
            expect(await findProviderSelect()).toBeEnabled();
        });
        expect(await findProviderSelect()).toHaveTextContent('OVH');
        expect(screen.getByRole('button', { name: 'Next' })).toBeEnabled();
        expect(screen.queryByText(domain.VerifyCode)).not.toBeInTheDocument();
    });

    it('goes to the Verify step after adding a domain when the flag is off', async () => {
        mockUseFlag(false);

        addDomain();

        expect(await screen.findByText(domain.VerifyCode)).toBeInTheDocument();
    });

    it('shows no provider select when the flag is off', () => {
        mockUseFlag(false);

        renderWithProviders(<DomainModal open domain={domain} />);

        expect(screen.queryByText('Domain provider')).not.toBeInTheDocument();
    });

    it('links the help box and the DNS settings of the DNS steps to the chosen provider', async () => {
        mockLookupZoneManager(domain.ID, 'unknown-provider');
        const ovh = getZoneManagerDetails(ZoneManager.OVH);
        renderWithProviders(<DomainModal open domain={domain} />);

        await chooseProvider('OVH');
        expect(screen.queryByText('Need help?')).not.toBeInTheDocument();
        fireEvent.click(screen.getByTitle('DKIM'));

        expect(screen.getByRole('link', { name: 'here' })).toHaveAttribute('href', ovh.knowledgeBaseUrl);
        expect(screen.getByRole('link', { name: 'OVH DNS settings' })).toHaveAttribute(
            'href',
            ovh.getDnsConsoleUrl(domain.DomainName)
        );
    });

    it.each(['Unknown', 'Other'])(
        'links the help box to the generic guide and shows no DNS settings link for %s',
        async (providerOption) => {
            mockLookupZoneManager(domain.ID, ZoneManager.OVH);
            renderWithProviders(<DomainModal open domain={domain} />);

            await chooseProvider(providerOption);
            expect(await findProviderSelect()).toHaveTextContent(providerOption);
            fireEvent.click(screen.getByTitle('DKIM'));

            expect(screen.getByRole('link', { name: 'here' })).toHaveAttribute(
                'href',
                getKnowledgeBaseUrl('/custom-domain')
            );
            expect(screen.queryByRole('link', { name: /DNS settings/ })).not.toBeInTheDocument();
        }
    );

    describe('Cloudflare proxy warning', () => {
        const queryProxyWarning = () => screen.queryByText(/Switch off the proxy status of these records to DNS Only/);

        it('warns on the DKIM step only when the lookup finds Cloudflare', async () => {
            mockLookupZoneManager(domain.ID, ZoneManager.CLOUDFLARE);
            renderWithProviders(<DomainModal open domain={domain} />);

            expect(await findProviderSelect()).toHaveTextContent('Cloudflare');
            fireEvent.click(screen.getByTitle('MX'));
            expect(queryProxyWarning()).not.toBeInTheDocument();

            fireEvent.click(screen.getByTitle('DKIM'));
            expect(queryProxyWarning()).toBeInTheDocument();
        });

        it('warns when Cloudflare is chosen over an unknown provider', async () => {
            mockLookupZoneManager(domain.ID, 'unknown-provider');
            renderWithProviders(<DomainModal open domain={domain} />);

            await chooseProvider('Cloudflare');
            fireEvent.click(screen.getByTitle('DKIM'));

            expect(queryProxyWarning()).toBeInTheDocument();
        });

        it('does not warn when another provider is chosen over a detected Cloudflare', async () => {
            mockLookupZoneManager(domain.ID, ZoneManager.CLOUDFLARE);
            renderWithProviders(<DomainModal open domain={domain} />);

            await chooseProvider('Other');
            expect(await findProviderSelect()).toHaveTextContent('Other');
            fireEvent.click(screen.getByTitle('DKIM'));

            expect(queryProxyWarning()).not.toBeInTheDocument();
        });

        it('does not warn for another detected provider', async () => {
            mockLookupZoneManager(domain.ID, ZoneManager.OVH);
            renderWithProviders(<DomainModal open domain={domain} />);

            expect(await findProviderSelect()).toHaveTextContent('OVH');
            fireEvent.click(screen.getByTitle('DKIM'));

            expect(queryProxyWarning()).not.toBeInTheDocument();
        });
    });
});

describe('DomainModal Easy Switch for Business', () => {
    const googleMx = ['mail.protonmail.ch', 'aspmx.l.google.com'];

    beforeEach(() => {
        mockUseFlag(true);
        mockB2BOnboardingEntitlement(true);
    });

    const mockLookupMx = (mx: string[]) => {
        addApiMock(`domains/${domain.ID}/lookup`, () => ({ ...lookup, Mx: mx }));
    };

    const queryMigrationLink = () => {
        return screen.queryByRole('button', { name: 'Import emails, calendars, contacts' });
    };

    const renderAfterLookup = async () => {
        renderWithProviders(<DomainModal open domain={domain} />);
        expect(await findProviderSelect()).toHaveTextContent('OVH');
    };

    it.each([
        ['Google', googleMx, 'google', '/easy-switch-for-business'],
        ['Microsoft', ['contoso-com.mail.protection.outlook.com'], 'microsoft', '/easy-switch-for-business-microsoft'],
    ])('links to the %s migration and its guide when the MX points to it', async (_, mx, routeSlug, kbSlug) => {
        mockLookupMx(mx);

        await renderAfterLookup();

        expect(queryMigrationLink()).toHaveAttribute(
            'href',
            expect.stringContaining(`/easy-switch/migration-assistant?provider=${routeSlug}`)
        );
        expect(screen.getByRole('link', { name: 'How to migrate to Proton' })).toHaveAttribute(
            'href',
            getKnowledgeBaseUrl(kbSlug)
        );
    });

    it('reports the click to the B2B onboarding telemetry from the domain modal', async () => {
        mockLookupMx(googleMx);
        await renderAfterLookup();

        fireEvent.click(queryMigrationLink()!);

        expect(sendTelemetryReport).toHaveBeenCalledWith(
            expect.objectContaining({
                measurementGroup: TelemetryMeasurementGroups.b2bOnboarding,
                event: TelemetryB2BOnboardingEvents.click_modal_item,
                dimensions: expect.objectContaining({ item: 'easy-switch', source: 'domain-modal' }),
            })
        );
    });

    it('hides the migration without the B2B onboarding entitlement', async () => {
        mockB2BOnboardingEntitlement(false);
        mockLookupMx(googleMx);

        await renderAfterLookup();

        expect(queryMigrationLink()).not.toBeInTheDocument();
    });

    it('hides the migration when the MX points to Proton only', async () => {
        mockLookupMx(['mail.protonmail.ch', 'mailsec.protonmail.ch']);

        await renderAfterLookup();

        expect(queryMigrationLink()).not.toBeInTheDocument();
    });

    it('waits for the lookup before showing the migration', async () => {
        const lookupResolver = addApiResolver(`domains/${domain.ID}/lookup`);
        renderWithProviders(<DomainModal open domain={domain} />);
        await waitFor(() => {
            expect(getLookupCalls(domain.ID)).toHaveLength(1);
        });

        expect(queryMigrationLink()).not.toBeInTheDocument();

        lookupResolver.resolve({ ...lookup, Mx: googleMx });
        await waitFor(() => {
            expect(queryMigrationLink()).toBeInTheDocument();
        });
    });
});

describe('DomainModal steps', () => {
    beforeEach(() => {
        mockUseFlag(false);
    });

    const customDomain = { ...domain, Type: DOMAIN_TYPE.CUSTOM } as Domain;
    const protonSubdomain = {
        ...domain,
        DomainName: 'acme.onproton.me',
        Type: DOMAIN_TYPE.PROTON_SUB,
    } as Domain;

    it.each(['Domain', 'Verify', 'Addresses', 'MX', 'SPF', 'DKIM', 'DMARC'])(
        'offers the %s step for a domain the organization owns',
        (step) => {
            renderWithProviders(<DomainModal open domain={customDomain} />);

            expect(screen.getByTitle(step)).toBeInTheDocument();
        }
    );

    it('offers only the domain and addresses steps for a Proton subdomain', () => {
        renderWithProviders(<DomainModal open domain={protonSubdomain} />);

        expect(screen.getByTitle('Domain')).toBeInTheDocument();
        expect(screen.getByTitle('Addresses')).toBeInTheDocument();
        ['Verify', 'MX', 'SPF', 'DKIM', 'DMARC'].forEach((step) => {
            expect(screen.queryByTitle(step)).not.toBeInTheDocument();
        });
    });

    it('explains that a Proton subdomain is provided and its DNS is managed for the organization', () => {
        renderWithProviders(<DomainModal open domain={protonSubdomain} />);

        expect(screen.getByText(/This subdomain is provided by Proton/)).toBeInTheDocument();
        expect(screen.queryByText(/Add a domain that you own/)).not.toBeInTheDocument();
    });

    it('asks for no domain provider for a Proton subdomain, whose DNS is managed for the organization', async () => {
        mockUseFlag(true);
        addApiMock(`domains/${protonSubdomain.ID}/lookup`, () => ({
            ...lookup,
            ZoneManager: { Key: ZoneManager.OVH, Name: 'OVH' },
        }));

        renderWithProviders(<DomainModal open domain={protonSubdomain} />);

        await waitFor(() => {
            expect(getLookupCalls(protonSubdomain.ID)).toHaveLength(1);
        });
        expect(screen.queryByText('Domain provider')).not.toBeInTheDocument();
    });

    it('moves from the domain to the addresses step, and finishes there, for a Proton subdomain', async () => {
        renderWithProviders(<DomainModal open domain={protonSubdomain} />);

        fireEvent.click(screen.getByRole('button', { name: 'Next' }));

        // The addresses step is the last one, so the primary action closes instead of going on.
        expect(await screen.findByRole('button', { name: 'Done' })).toBeInTheDocument();
        expect(screen.getByTitle('Addresses').className).toContain('is-selected');
        expect(screen.queryByRole('button', { name: 'Next' })).not.toBeInTheDocument();
    });

    it('keeps the verification flow for a domain the organization owns', async () => {
        renderWithProviders(<DomainModal open domain={customDomain} />);

        fireEvent.click(screen.getByRole('button', { name: 'Next' }));

        // The next step after the domain is the ownership verification, not the addresses.
        expect(await screen.findByText('mail')).toBeInTheDocument();
        expect(screen.getByTitle('Verify').className).toContain('is-selected');
        expect(screen.getByTitle('Addresses').className).not.toContain('is-selected');
    });
});
