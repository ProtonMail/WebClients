import { createSelector } from '@reduxjs/toolkit';

import { getOrganizationKeyInfo } from '@proton/shared/lib/organization/helper';

import { selectAddresses } from '../addresses';
import { selectOrganization } from '../organization';
import { selectOrganizationKey } from './index';

export const selectOrganizationKeyInfo = createSelector(
    [selectOrganization, selectOrganizationKey, selectAddresses],
    (organization, organizationKey, addresses) =>
        getOrganizationKeyInfo(organization.value, organizationKey.value, addresses.value)
);
