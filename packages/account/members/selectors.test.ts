import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import { type Domain, DOMAIN_STATE } from '@proton/shared/lib/interfaces/Domain';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { buildUser } from '@proton/shared/testing/buildUser';

import { selectMemberAddressRules } from './selectors';

describe('selectMemberAddressRules', () => {
    const verifiedDomain = { State: DOMAIN_STATE.DOMAIN_STATE_VERIFIED, Flags: { 'mail-intent': true } } as Domain;

    const getRules = ({
        organization = {},
        domains = [],
        hasExternalMembers = false,
        hasCustomDomainAddresses = false,
    }: {
        organization?: Partial<Organization>;
        domains?: Domain[];
        hasExternalMembers?: boolean;
        hasCustomDomainAddresses?: boolean;
    }) =>
        selectMemberAddressRules.resultFunc(
            { value: organization } as any,
            { value: domains } as any,
            {
                hasEntitlement: (name: EntitlementName) =>
                    name === EntitlementName.ExternalManagedMembers && hasExternalMembers,
                hasCustomDomainAddresses,
            } as unknown as EntitlementChecksForOrgAndUser
        );

    it('shows the addresses of members on plans with addresses', () => {
        expect(getRules({ organization: { MaxAddresses: 10 } })).toMatchObject({
            showAddressesSection: true,
            showAddAddress: true,
            useEmail: false,
        });
    });

    it('adds an external email for external members without a verified domain', () => {
        expect(getRules({ hasExternalMembers: true })).toMatchObject({
            showAddressesSection: true,
            showAddAddress: true,
            useEmail: true,
        });
    });

    it('adds addresses of external members on a verified custom domain', () => {
        expect(
            getRules({ hasExternalMembers: true, hasCustomDomainAddresses: true, domains: [verifiedDomain] })
        ).toMatchObject({ showAddAddress: true, useEmail: false, verifiedMailDomains: [verifiedDomain] });
    });

    it('does not add addresses in MSP subsidiary organizations', () => {
        expect(getRules({ organization: { MaxAddresses: 10, IsSubsidiary: true } }).showAddAddress).toBe(false);
    });

    it('reads the rules from the store', () => {
        const state = {
            organization: { value: { MaxAddresses: 10 } },
            domains: { value: [verifiedDomain] },
            subscription: { value: undefined },
            entitlements: { value: undefined },
            entitlementCatalog: { value: undefined },
            user: { value: buildUser() },
        } as unknown as Parameters<typeof selectMemberAddressRules>[0];

        expect(selectMemberAddressRules(state)).toMatchObject({
            hasExternalMemberCapableB2BPlan: false,
            verifiedMailDomains: [verifiedDomain],
            showAddressesSection: true,
            showAddAddress: true,
        });
    });
});
