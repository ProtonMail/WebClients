import { useCustomDomains } from '@proton/account/domains/hooks';
import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useOrganization } from '@proton/account/organization/hooks';
import { DOMAIN_TYPE } from '@proton/shared/lib/interfaces/Domain';
import { useFlag } from '@proton/unleash/useFlag';

interface ProtonSubdomainEligibility {
    /** The organization is offered the feature at all: the flag is on and the plan qualifies. */
    isAvailable: boolean;
    /** Offered the feature, has a free domain slot, and does not already hold its one subdomain. */
    canClaim: boolean;
    loading: boolean;
}

/**
 * The conditions that decide whether an organization may claim a subdomain on a Proton apex, composed once so that
 * onboarding, settings and the setup guide cannot drift apart. They mirror the server's: the `B2BProtonSubdomains`
 * flag, a business plan with the inbox product, a free domain slot and no subdomain yet.
 *
 * This is UX only. `POST /domains` re-runs every condition server-side and is the authority.
 */
const useCanClaimProtonSubdomain = (): ProtonSubdomainEligibility => {
    const isFeatureFlagEnabled = useFlag('B2BProtonSubdomains');
    const [entitlements, loadingEntitlements] = useEntitlementChecksForOrgAndUser();
    const [organization, loadingOrganization] = useOrganization();
    const [customDomains, loadingCustomDomains] = useCustomDomains();

    /**
     * An empty list does not prove the organization holds no subdomain: an admin without `account.domain.read`
     * gets one too. The claim is left available in that case rather than hidden, because `POST /domains` enforces
     * one-per-organization and answers with a refusal the flow already shows and recovers from.
     */
    const hasProtonSubdomain = (customDomains || []).some(({ Type }) => Type === DOMAIN_TYPE.PROTON_SUB);
    const hasFreeDomainSlot = (organization?.UsedDomains || 0) < (organization?.MaxDomains || 0);

    const isAvailable = isFeatureFlagEnabled && entitlements.isMailB2B;

    return {
        isAvailable,
        canClaim: isAvailable && hasFreeDomainSlot && !hasProtonSubdomain,
        loading: loadingEntitlements || loadingOrganization || loadingCustomDomains,
    };
};

export default useCanClaimProtonSubdomain;
