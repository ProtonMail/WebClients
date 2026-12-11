import { getAdminRolesPageAvailability } from './getAdminRolesPageAvailability';

const getAvailability = ({
    canReadRoles = true,
    isAdminRolesUIShown = true,
    isCustomAdminRolesEnabled = true,
}: {
    canReadRoles?: boolean;
    isAdminRolesUIShown?: boolean;
    isCustomAdminRolesEnabled?: boolean;
}) =>
    getAdminRolesPageAvailability({
        permissions: { 'account.role.read': canReadRoles },
        isAdminRolesUIShown,
        isCustomAdminRolesEnabled,
    }).adminRoles;

describe('getAdminRolesPageAvailability', () => {
    it('shows the page when the flag is on, the admin roles UI is shown and the user can read roles', () => {
        expect(getAvailability({})).toBe(true);
    });

    it('hides the page when the CustomAdminRoles flag is off', () => {
        expect(getAvailability({ isCustomAdminRolesEnabled: false })).toBe(false);
    });

    it('hides the page when the admin roles UI is hidden', () => {
        expect(getAvailability({ isAdminRolesUIShown: false })).toBe(false);
    });

    it('hides the page without account.role.read', () => {
        expect(getAvailability({ canReadRoles: false })).toBe(false);
    });
});
