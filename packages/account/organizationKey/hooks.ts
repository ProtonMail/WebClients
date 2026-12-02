import { baseUseSelector } from '@proton/react-redux-store/ProtonStoreContext';
import { createHooks } from '@proton/redux-utilities/hooks';
import { validateOrganizationKey } from '@proton/shared/lib/organization/helper';

import { useAddresses } from '../addresses/hooks';
import { useOrganization } from '../organization/hooks';
import { organizationKeyThunk, selectOrganizationKey } from './index';
import { selectOrganizationKeyInfo } from './selectors';

const hooks = createHooks(organizationKeyThunk, selectOrganizationKey);

export const useOrganizationKey = hooks.useValue;
export const useGetOrganizationKey = hooks.useGet;

/**
 * {@link selectOrganizationKeyInfo} and why the admin can't use the key, loading the organization, its key and the
 * addresses it reads. The error stays empty until all three have loaded.
 */
export const useOrganizationKeyInfo = () => {
    const [, loadingOrganization] = useOrganization();
    const [, loadingOrganizationKey] = useOrganizationKey();
    const [, loadingAddresses] = useAddresses();
    const organizationKeyInfo = baseUseSelector(selectOrganizationKeyInfo);
    const loading = loadingOrganization || loadingOrganizationKey || loadingAddresses;
    // Not a selector: the error is translated, so it must follow language changes
    return {
        organizationKeyInfo,
        organizationKeyError: loading ? undefined : validateOrganizationKey(organizationKeyInfo),
        loading,
    };
};
