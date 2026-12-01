import { PLANS } from '@proton/payments/core/constants';
import { APPS, type APP_NAMES, ORGANIZATION_STATE } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';

import { getOrganizationFiltersPageAvailability } from './getOrganizationFiltersPageAvailability';

const setUpWithKeys = { RequiresKey: 1, HasKeys: 1 };
const setUpWithoutKeys = { RequiresKey: 0, Name: 'Organization' };
const notSetUp = { RequiresKey: 1, HasKeys: 0 };

const getOrganization = (overrides: Partial<OrganizationExtended> = {}) =>
    ({
        State: ORGANIZATION_STATE.ACTIVE,
        PlanName: PLANS.MAIL_PRO,
        ...setUpWithKeys,
        ...overrides,
    }) as OrganizationExtended;

const getAvailability = ({
    app = APPS.PROTONCONSOLE,
    organization = getOrganization(),
    hasExternalManagedMembers = false,
    isPassB2BWithoutMail = false,
    canReadFilters = true,
}: {
    app?: APP_NAMES;
    organization?: OrganizationExtended;
    hasExternalManagedMembers?: boolean;
    isPassB2BWithoutMail?: boolean;
    canReadFilters?: boolean;
}) =>
    getOrganizationFiltersPageAvailability({
        app,
        organization,
        entitlements: { hasExternalManagedMembers, isPassB2BWithoutMail },
        permissions: { 'account.organization_filter.read': canReadFilters },
    }).organizationFilters;

describe('getOrganizationFiltersPageAvailability', () => {
    it.each([APPS.PROTONCONSOLE, APPS.PROTONACCOUNT])('shows the page in %s', (app) => {
        expect(getAvailability({ app })).toBe(true);
    });

    it('hides the page in VPN settings', () => {
        expect(getAvailability({ app: APPS.PROTONVPN_SETTINGS })).toBe(false);
    });

    it('shows the page to a set-up organization without keys', () => {
        expect(getAvailability({ organization: getOrganization(setUpWithoutKeys) })).toBe(true);
    });

    it('hides the page without permission to read organization filters', () => {
        expect(getAvailability({ canReadFilters: false })).toBe(false);
    });

    it('hides the page from an organization with external managed members', () => {
        expect(getAvailability({ hasExternalManagedMembers: true })).toBe(false);
    });

    it('hides the page from an MSP subsidiary', () => {
        expect(getAvailability({ organization: getOrganization({ IsSubsidiary: true }) })).toBe(false);
    });

    it('hides the page from a Pass Family organization', () => {
        expect(getAvailability({ organization: getOrganization({ PlanName: PLANS.PASS_FAMILY }) })).toBe(false);
    });

    it('hides the page from a Pass business organization without Mail', () => {
        expect(getAvailability({ isPassB2BWithoutMail: true })).toBe(false);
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
            getOrganizationFiltersPageAvailability({
                app: APPS.PROTONCONSOLE,
                organization: undefined,
                entitlements: { hasExternalManagedMembers: false, isPassB2BWithoutMail: false },
                permissions: { 'account.organization_filter.read': true },
            }).organizationFilters
        ).toBe(false);
    });
});
