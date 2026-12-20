import { PLANS } from '@proton/payments/core/constants';
import { USER_ROLES } from '@proton/shared/lib/constants';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import type { User } from '@proton/shared/lib/interfaces/User';

import { getIsLumoOrganizationAdmin } from './lumoPlanState';

const { ADMIN_ROLE, MEMBER_ROLE } = USER_ROLES;

const user = (Role: number) => ({ Role }) as User;
const organization = (PlanName: string) => ({ PlanName }) as Organization;

describe('getIsLumoOrganizationAdmin', () => {
    it('is true for the admin of an organization', () => {
        expect(getIsLumoOrganizationAdmin(user(ADMIN_ROLE), organization(PLANS.LUMO_BUSINESS))).toBe(true);
    });

    it('is false for a member of an organization', () => {
        expect(getIsLumoOrganizationAdmin(user(MEMBER_ROLE), organization(PLANS.LUMO_BUSINESS))).toBe(false);
    });

    it('is false without an organization, or for a plan for one person', () => {
        expect(getIsLumoOrganizationAdmin(user(ADMIN_ROLE), undefined)).toBe(false);
        expect(getIsLumoOrganizationAdmin(user(ADMIN_ROLE), organization(PLANS.LUMO))).toBe(false);
    });
});
