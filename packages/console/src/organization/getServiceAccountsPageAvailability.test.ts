import { ORGANIZATION_STATE } from '@proton/shared/lib/constants';
import type { OrganizationExtended } from '@proton/shared/lib/interfaces/Organization';

import { getServiceAccountsPageAvailability } from './getServiceAccountsPageAvailability';

const setUpWithKeys = { RequiresKey: 1, HasKeys: 1 };
const setUpWithoutKeys = { RequiresKey: 0, Name: 'Organization' };
const notSetUp = { RequiresKey: 1, HasKeys: 0 };

const getOrganization = (overrides: Partial<OrganizationExtended> = {}) =>
    ({ State: ORGANIZATION_STATE.ACTIVE, ...setUpWithKeys, ...overrides }) as OrganizationExtended;

const getAvailability = ({
    organization = getOrganization(),
    hasServiceAccounts = true,
    canReadServiceAccounts = true,
    isServiceAccountsEnabled = true,
}: {
    organization?: OrganizationExtended;
    hasServiceAccounts?: boolean;
    canReadServiceAccounts?: boolean;
    isServiceAccountsEnabled?: boolean;
}) =>
    getServiceAccountsPageAvailability({
        organization,
        entitlements: { hasServiceAccounts },
        permissions: { 'account.service_account.read': canReadServiceAccounts },
        isServiceAccountsEnabled,
    }).serviceAccounts;

describe('getServiceAccountsPageAvailability', () => {
    it('shows the page with the flag, a set-up organization, the entitlement and the permission', () => {
        expect(getAvailability({})).toBe(true);
    });

    it('shows the page to a set-up organization without keys', () => {
        expect(getAvailability({ organization: getOrganization(setUpWithoutKeys) })).toBe(true);
    });

    it('shows the page to an organization that is not active', () => {
        expect(getAvailability({ organization: getOrganization({ State: ORGANIZATION_STATE.DELINQUENT }) })).toBe(true);
    });

    it('hides the page when the ServiceAccounts flag is off', () => {
        expect(getAvailability({ isServiceAccountsEnabled: false })).toBe(false);
    });

    it('hides the page without the max-service-accounts entitlement', () => {
        expect(getAvailability({ hasServiceAccounts: false })).toBe(false);
    });

    it('hides the page without permission to read service accounts', () => {
        expect(getAvailability({ canReadServiceAccounts: false })).toBe(false);
    });

    it('hides the page from an organization that is not set up', () => {
        expect(getAvailability({ organization: getOrganization(notSetUp) })).toBe(false);
    });

    it('hides the page without an organization', () => {
        expect(
            getServiceAccountsPageAvailability({
                organization: undefined,
                entitlements: { hasServiceAccounts: true },
                permissions: { 'account.service_account.read': true },
                isServiceAccountsEnabled: true,
            }).serviceAccounts
        ).toBe(false);
    });
});
