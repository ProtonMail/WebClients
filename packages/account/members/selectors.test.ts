import { ADDON_NAMES, PLANS } from '@proton/payments/core/constants';
import { EntitlementName } from '@proton/payments/core/entitlements/entitlement-names';
import type { EntitlementCatalog, EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import { createEntitlementResolverForSelection } from '@proton/payments/core/entitlements/resolver';
import { buildEntitlementCatalog } from '@proton/payments/testing/buildEntitlementCatalog';
import { buildSubscription } from '@proton/payments/testing/buildSubscription';
import { type Domain, DOMAIN_STATE } from '@proton/shared/lib/interfaces/Domain';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { buildUser } from '@proton/shared/testing/buildUser';

import { selectMemberAddressRules, selectMemberCapabilities } from './selectors';

const getEntitlements = ({
    names = [],
    quantities = {},
    hasCustomDomainAddresses = false,
    entitlementCatalog,
}: {
    names?: EntitlementName[];
    quantities?: Partial<Record<EntitlementName, number>>;
    hasCustomDomainAddresses?: boolean;
    entitlementCatalog?: EntitlementCatalog;
}) =>
    ({
        hasEntitlement: (name: EntitlementName) => names.includes(name),
        quantityTotal: (name: EntitlementName) => quantities[name] ?? 0,
        hasCustomDomainAddresses,
        withSelection: (selection: PLANS) => createEntitlementResolverForSelection(entitlementCatalog, selection),
    }) as unknown as EntitlementChecksForOrgAndUser;

const storeState = {
    organization: { value: { MaxAddresses: 10 } },
    domains: { value: [] },
    subscription: { value: undefined },
    entitlements: { value: undefined },
    entitlementCatalog: { value: undefined },
    user: { value: buildUser() },
} as unknown as Parameters<typeof selectMemberAddressRules>[0];

describe('selectMemberCapabilities', () => {
    const getCapabilities = ({
        organization = {},
        subscriptions,
        names,
        quantities,
        entitlementCatalog,
    }: {
        organization?: Partial<Organization>;
        subscriptions?: ReturnType<typeof buildSubscription>[];
        names?: EntitlementName[];
        quantities?: Partial<Record<EntitlementName, number>>;
        entitlementCatalog?: EntitlementCatalog;
    }) =>
        selectMemberCapabilities.resultFunc(
            { value: organization } as any,
            { value: subscriptions } as any,
            getEntitlements({ names, quantities, entitlementCatalog })
        );

    it('lets admins configure everything on plans without external members', () => {
        expect(getCapabilities({})).toMatchObject({
            hasExternalMemberCapableB2BPlan: false,
            allowVpnAccessConfiguration: true,
            allowPrivateMemberConfiguration: true,
        });
    });

    it('does not configure VPN access or private members of external members', () => {
        expect(getCapabilities({ names: [EntitlementName.ExternalManagedMembers] })).toMatchObject({
            hasExternalMemberCapableB2BPlan: true,
            allowVpnAccessConfiguration: false,
            allowPrivateMemberConfiguration: false,
        });
    });

    it('configures VPN access of external members on the VPN and Pass bundle, in any of the subscriptions', () => {
        const subscriptions = [buildSubscription(PLANS.MAIL_PRO), buildSubscription(PLANS.VPN_PASS_BUNDLE_BUSINESS)];
        expect(
            getCapabilities({ names: [EntitlementName.ExternalManagedMembers], subscriptions })
                .allowVpnAccessConfiguration
        ).toBe(true);
    });

    it('includes Lumo for every member on Visionary, and VPN for every new member on VPN business plans', () => {
        expect(getCapabilities({ subscriptions: [buildSubscription(PLANS.MAIL_PRO)] })).toMatchObject({
            lumoIncludedForEveryMember: false,
            vpnForEveryNewMember: false,
        });
        expect(getCapabilities({ subscriptions: [buildSubscription(PLANS.VISIONARY)] })).toMatchObject({
            lumoIncludedForEveryMember: true,
            vpnForEveryNewMember: false,
        });
        expect(
            getCapabilities({
                subscriptions: [buildSubscription(PLANS.PASS_PRO), buildSubscription(PLANS.VPN_BUSINESS)],
            }).vpnForEveryNewMember
        ).toBe(true);
    });

    it('includes the writing assistant for every member only when a plan itself includes it', () => {
        // As in the catalog: bundlebiz2025 includes it, bundlepro2024 sells it as an add-on
        const entitlementCatalog = buildEntitlementCatalog(
            { [PLANS.BUNDLE_BIZ_2025]: [EntitlementName.MaxScribe], [PLANS.BUNDLE_PRO_2024]: [] },
            { [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: [EntitlementName.MaxScribe] }
        );
        const getAIIncluded = (subscription: ReturnType<typeof buildSubscription>) =>
            getCapabilities({ subscriptions: [subscription], entitlementCatalog }).aiIncludedForEveryMember;

        expect(getAIIncluded(buildSubscription(PLANS.BUNDLE_BIZ_2025))).toBe(true);
        expect(
            getAIIncluded(
                buildSubscription({ [PLANS.BUNDLE_PRO_2024]: 1, [ADDON_NAMES.MEMBER_SCRIBE_BUNDLE_PRO_2024]: 3 })
            )
        ).toBe(false);
    });

    it('invites existing Proton users up to the max invitations entitlement', () => {
        expect(getCapabilities({})).toMatchObject({ maxInvitations: 0, canInviteProtonUsers: false });
        expect(getCapabilities({ quantities: { [EntitlementName.MaxInvitations]: 3 } })).toMatchObject({
            maxInvitations: 3,
            canInviteProtonUsers: true,
        });
    });

    it('tells family groups apart', () => {
        expect(getCapabilities({ organization: { PlanName: PLANS.DUO } }).isFamilyGroup).toBe(true);
        expect(getCapabilities({ organization: { PlanName: PLANS.VISIONARY } }).isFamilyGroup).toBe(false);
    });

    it('invites accounts without a Proton Mail address only with the external invited members entitlement', () => {
        expect(getCapabilities({}).canInviteExternalAccounts).toBe(false);
        expect(getCapabilities({ names: [EntitlementName.ExternalInvitedMembers] }).canInviteExternalAccounts).toBe(
            true
        );
    });

    it('distributes storage on plans with storage, or with more space assigned than the organization has', () => {
        expect(getCapabilities({ names: [EntitlementName.MaxSpace] }).planSupportsMemberStorage).toBe(true);
        expect(getCapabilities({ organization: { AssignedSpace: 2, MaxSpace: 1 } }).planSupportsMemberStorage).toBe(
            true
        );
        expect(getCapabilities({ organization: { AssignedSpace: 1, MaxSpace: 1 } }).planSupportsMemberStorage).toBe(
            false
        );
    });

    it('reads the capabilities from the store', () => {
        expect(selectMemberCapabilities(storeState)).toMatchObject({
            hasExternalMemberCapableB2BPlan: false,
            planSupportsMemberStorage: false,
        });
    });
});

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
            getEntitlements({ hasCustomDomainAddresses }),
            { hasExternalMemberCapableB2BPlan: hasExternalMembers } as ReturnType<typeof selectMemberCapabilities>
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
        expect(selectMemberAddressRules(storeState)).toMatchObject({
            hasMaxAddresses: true,
            showAddressesSection: true,
            showAddAddress: true,
            useEmail: false,
        });
    });
});
