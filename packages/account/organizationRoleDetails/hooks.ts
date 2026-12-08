import { createHooks } from '@proton/redux-utilities/hooks';

import { organizationRoleDetailsThunk, selectOrganizationRoleDetails } from './index';

const hooks = createHooks(organizationRoleDetailsThunk, selectOrganizationRoleDetails);

export const useOrganizationRoleDetails = hooks.useValue;
export const useGetOrganizationRoleDetails = hooks.useGet;
