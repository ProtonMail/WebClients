import { getAdminRolesPageAvailability } from './getAdminRolesPageAvailability';

const getAvailability = (overrides: Partial<Parameters<typeof getAdminRolesPageAvailability>[0]>) =>
    getAdminRolesPageAvailability({
        organization: { RequiresKey: 1, HasKeys: 1, Name: 'Organization' },
        permissions: { 'account.role.read': true },
        isAdminRolesUIShown: true,
        isCustomAdminRolesEnabled: true,
        ...overrides,
    }).adminRoles;

describe('getAdminRolesPageAvailability', () => {
    it('shows the page when the flag is on, the admin roles UI is shown and the user can read roles', () => {
        expect(getAvailability({})).toBe(true);
    });

    it('hides the page until the required organization keys are set up', () => {
        expect(getAvailability({ organization: { RequiresKey: 1, HasKeys: 0, Name: 'Organization' } })).toBe(false);
    });

    it('requires a name to complete setup when keys are optional', () => {
        expect(getAvailability({ organization: { RequiresKey: 0, HasKeys: 0, Name: '' } })).toBe(false);
        expect(getAvailability({ organization: { RequiresKey: 0, HasKeys: 0, Name: 'Organization' } })).toBe(true);
    });

    it('hides the page without an organization', () => {
        expect(getAvailability({ organization: undefined })).toBe(false);
    });

    it('hides the page when the CustomAdminRoles flag is off', () => {
        expect(getAvailability({ isCustomAdminRolesEnabled: false })).toBe(false);
    });

    it('hides the page when the admin roles UI is hidden', () => {
        expect(getAvailability({ isAdminRolesUIShown: false })).toBe(false);
    });

    it('hides the page without account.role.read', () => {
        expect(getAvailability({ permissions: { 'account.role.read': false } })).toBe(false);
    });
});
