import { renderHook } from '@testing-library/react';

import type { Domain } from '@proton/shared/lib/interfaces/Domain';
import { DOMAIN_TYPE } from '@proton/shared/lib/interfaces/Domain';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';

import useCanClaimProtonSubdomain from './useCanClaimProtonSubdomain';

let mockFlag = true;
let mockEntitlements: [{ isMailB2B: boolean }, boolean] = [{ isMailB2B: true }, false];
let mockOrganization: [Partial<Organization> | undefined, boolean] = [{ UsedDomains: 0, MaxDomains: 3 }, false];
let mockCustomDomains: [Partial<Domain>[] | undefined, boolean] = [[], false];

vi.mock('@proton/unleash/useFlag', () => ({ useFlag: () => mockFlag }));
vi.mock('@proton/account/entitlementCatalog/hooks', () => ({
    useEntitlementChecksForOrgAndUser: () => mockEntitlements,
}));
vi.mock('@proton/account/organization/hooks', () => ({ useOrganization: () => mockOrganization }));
vi.mock('@proton/account/domains/hooks', () => ({ useCustomDomains: () => mockCustomDomains }));

const protonSubdomain = { ID: '1', Type: DOMAIN_TYPE.PROTON_SUB } as Domain;
const customDomain = { ID: '2', Type: DOMAIN_TYPE.CUSTOM } as Domain;

const render = () => renderHook(() => useCanClaimProtonSubdomain()).result.current;

describe('useCanClaimProtonSubdomain', () => {
    beforeEach(() => {
        mockFlag = true;
        mockEntitlements = [{ isMailB2B: true }, false];
        mockOrganization = [{ UsedDomains: 0, MaxDomains: 3 }, false];
        mockCustomDomains = [[], false];
    });

    it('offers the claim when all four conditions hold', () => {
        expect(render()).toEqual({
            isAvailable: true,
            canClaim: true,
            loading: false,
        });
    });

    it('offers nothing when the feature flag is off', () => {
        mockFlag = false;
        expect(render()).toMatchObject({ isAvailable: false, canClaim: false });
    });

    it('offers nothing when the plan does not qualify', () => {
        mockEntitlements = [{ isMailB2B: false }, false];
        expect(render()).toMatchObject({ isAvailable: false, canClaim: false });
    });

    it('keeps the feature visible but unclaimable when every domain slot is used', () => {
        mockOrganization = [{ UsedDomains: 3, MaxDomains: 3 }, false];
        // The settings entry point renders disabled rather than disappearing, so the two differ here.
        expect(render()).toMatchObject({ isAvailable: true, canClaim: false });
    });

    it('treats a missing organization as having no free slot', () => {
        mockOrganization = [undefined, true];
        expect(render()).toMatchObject({ isAvailable: true, canClaim: false, loading: true });
    });

    it('keeps the feature visible but unclaimable once the organization holds its one subdomain', () => {
        mockCustomDomains = [[protonSubdomain, customDomain], false];
        expect(render()).toMatchObject({ isAvailable: true, canClaim: false });
    });

    it('does not count a custom domain as the organization subdomain', () => {
        mockCustomDomains = [[customDomain], false];
        expect(render()).toMatchObject({ canClaim: true });
    });

    it.each([
        ['the entitlements', () => (mockEntitlements = [{ isMailB2B: true }, true])],
        ['the organization', () => (mockOrganization = [undefined, true])],
        ['the domains', () => (mockCustomDomains = [undefined, true])],
    ])('reports loading while %s are still being fetched', (_case, setUp) => {
        setUp();
        expect(render().loading).toBe(true);
    });

    it('still offers the claim to an admin who cannot read the domains, and leaves the refusal to the server', () => {
        // `useCustomDomains` answers with an empty list rather than an error for an admin without
        // `account.domain.read`, so "no subdomain yet" cannot be concluded from it.
        mockCustomDomains = [[], false];
        expect(render()).toMatchObject({ isAvailable: true, canClaim: true });
    });
});
