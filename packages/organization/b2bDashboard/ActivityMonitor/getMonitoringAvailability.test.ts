import { PLANS } from '@proton/payments/core/constants';
import type { EntitlementChecksForOrgAndUser } from '@proton/payments/core/entitlements/interface';
import {
    type CataloguedPlan,
    buildOrgAndUserEntitlementChecks,
} from '@proton/payments/testing/prodCatalogGrantsForTesting';
import { ORGANIZATION_STATE } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';

import { getMonitoringAvailability } from './getMonitoringAvailability';

const setUpWithKeys = { RequiresKey: 1, HasKeys: 1 };
const setUpWithoutKeys = { RequiresKey: 0, Name: 'Organization' };
const notSetUp = { RequiresKey: 1, HasKeys: 0 };

const getOrganization = (overrides: Partial<OrganizationExtended> = {}) =>
    ({ State: ORGANIZATION_STATE.ACTIVE, ...setUpWithKeys, ...overrides }) as OrganizationExtended;

const getAvailability = ({
    organization = getOrganization(),
    plans = [],
    entitlements = {},
}: {
    organization?: OrganizationExtended;
    plans?: CataloguedPlan[];
    entitlements?: Partial<EntitlementChecksForOrgAndUser>;
}) =>
    getMonitoringAvailability({
        organization,
        entitlements: {
            ...buildOrgAndUserEntitlementChecks({ subscriptionPlans: plans, organization }),
            ...entitlements,
        },
    });

describe('getMonitoringAvailability', () => {
    it('monitors accounts and the organization once the organization is set up', () => {
        expect(getAvailability({ plans: [PLANS.MAIL_PRO] })).toMatchObject({ accounts: true, organization: true });
        expect(getAvailability({ organization: getOrganization(setUpWithoutKeys) })).toMatchObject({
            accounts: true,
            organization: true,
        });
    });

    it('monitors only accounts for a business plan whose organization is not set up yet', () => {
        expect(getAvailability({ organization: getOrganization(notSetUp), plans: [PLANS.MAIL_PRO] })).toMatchObject({
            accounts: true,
            organization: false,
        });
    });

    it('monitors nothing for a consumer plan without an organization set up', () => {
        expect(getAvailability({ organization: getOrganization(notSetUp), plans: [PLANS.MAIL] })).toEqual({
            accounts: false,
            organization: false,
            vpnGateways: false,
            pass: false,
            passUpsell: false,
        });
    });

    it('monitors VPN gateways with the VPN activity monitor', () => {
        expect(getAvailability({ plans: [PLANS.MAIL_PRO] }).vpnGateways).toBe(false);
        expect(
            getAvailability({ plans: [PLANS.MAIL_PRO], entitlements: { hasVpnActivityMonitor: true } }).vpnGateways
        ).toBe(true);
    });

    it('monitors Pass with the Pass activity monitor', () => {
        expect(getAvailability({ plans: [PLANS.PASS_PRO] }).pass).toBe(false);
        expect(getAvailability({ plans: [PLANS.PASS_BUSINESS] }).pass).toBe(true);
    });

    it('offers the Pass upsell to a set-up Pass B2B organization without the Pass activity monitor', () => {
        expect(getAvailability({ plans: [PLANS.PASS_PRO] }).passUpsell).toBe(true);
        expect(getAvailability({ plans: [PLANS.PASS_BUSINESS] }).passUpsell).toBe(false);
        expect(getAvailability({ plans: [PLANS.MAIL_PRO] }).passUpsell).toBe(false);
        expect(getAvailability({ organization: getOrganization(notSetUp), plans: [PLANS.PASS_PRO] }).passUpsell).toBe(
            false
        );
    });

    it('monitors neither VPN gateways nor Pass without an organization', () => {
        expect(
            getMonitoringAvailability({
                organization: undefined,
                entitlements: {
                    isB2B: true,
                    hasVpnActivityMonitor: true,
                    hasPassActivityMonitor: true,
                    isPassB2BWithoutActivityMonitor: false,
                },
            })
        ).toMatchObject({ vpnGateways: false, pass: false });
    });
});
