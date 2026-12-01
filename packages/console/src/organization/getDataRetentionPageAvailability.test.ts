import { PLANS } from '@proton/payments/core/constants';
import { APPS, type APP_NAMES, ORGANIZATION_STATE } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';

import { getDataRetentionPageAvailability } from './getDataRetentionPageAvailability';

const setUpWithKeys = { RequiresKey: 1, HasKeys: 1 };
const setUpWithoutKeys = { RequiresKey: 0, Name: 'Organization' };
const notSetUp = { RequiresKey: 1, HasKeys: 0 };

const getOrganization = (overrides: Partial<OrganizationExtended> = {}) =>
    ({
        State: ORGANIZATION_STATE.ACTIVE,
        PlanName: PLANS.BUNDLE_BIZ_2025,
        ...setUpWithKeys,
        ...overrides,
    }) as OrganizationExtended;

const getAvailability = ({
    app = APPS.PROTONCONSOLE,
    organization = getOrganization(),
    canReadRetention = true,
    isRetentionPoliciesEnabled = true,
}: {
    app?: APP_NAMES;
    organization?: OrganizationExtended;
    canReadRetention?: boolean;
    isRetentionPoliciesEnabled?: boolean;
}) =>
    getDataRetentionPageAvailability({
        app,
        organization,
        permissions: { 'account.data_retention.read': canReadRetention },
        isRetentionPoliciesEnabled,
    }).dataRetention;

describe('getDataRetentionPageAvailability', () => {
    it.each([PLANS.BUNDLE_BIZ_2025, PLANS.VISIONARY, PLANS.BUNDLE_PRO_2024])(
        'shows the page to a %s organization',
        (plan) => {
            expect(getAvailability({ organization: getOrganization({ PlanName: plan }) })).toBe(true);
        }
    );

    it.each([PLANS.BUNDLE_PRO, PLANS.MAIL_PRO, PLANS.MAIL_BUSINESS, PLANS.PASS_BUSINESS])(
        'hides the page from a %s organization',
        (plan) => {
            expect(getAvailability({ organization: getOrganization({ PlanName: plan }) })).toBe(false);
        }
    );

    it('shows the page in Account', () => {
        expect(getAvailability({ app: APPS.PROTONACCOUNT })).toBe(true);
    });

    it('hides the page in VPN settings', () => {
        expect(getAvailability({ app: APPS.PROTONVPN_SETTINGS })).toBe(false);
    });

    it('hides the page when the DataRetentionPolicy flag is off', () => {
        expect(getAvailability({ isRetentionPoliciesEnabled: false })).toBe(false);
    });

    it('hides the page without permission to read retention rules', () => {
        expect(getAvailability({ canReadRetention: false })).toBe(false);
    });

    it('shows the page to a set-up organization without keys', () => {
        expect(getAvailability({ organization: getOrganization(setUpWithoutKeys) })).toBe(true);
    });

    it('hides the page from an organization that is not set up', () => {
        expect(getAvailability({ organization: getOrganization(notSetUp) })).toBe(false);
    });

    it('hides the page from an organization that is not active', () => {
        expect(getAvailability({ organization: getOrganization({ State: ORGANIZATION_STATE.DELINQUENT }) })).toBe(
            false
        );
    });

    it('hides the page without an organization', () => {
        expect(
            getDataRetentionPageAvailability({
                app: APPS.PROTONCONSOLE,
                organization: undefined,
                permissions: { 'account.data_retention.read': true },
                isRetentionPoliciesEnabled: true,
            }).dataRetention
        ).toBe(false);
    });
});
