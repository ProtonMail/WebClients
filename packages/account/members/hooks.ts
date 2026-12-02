import { baseUseSelector } from '@proton/react-redux-store/ProtonStoreContext';
import { createHooks } from '@proton/redux-utilities/hooks';

import { useCustomDomains } from '../domains/hooks';
import { useEntitlementChecksForOrgAndUser } from '../entitlementCatalog/hooks';
import { membersThunk, selectMembers } from './index';
import { selectMemberAddressRules, selectMemberCapabilities } from './selectors';

const hooks = createHooks(membersThunk, selectMembers);

export const useMembers = hooks.useValue;
export const useGetMembers = hooks.useGet;

/** {@link selectMemberCapabilities}, and whether the organization, subscriptions and entitlements it reads are loading. */
export const useMemberCapabilities = () => {
    const [, loading] = useEntitlementChecksForOrgAndUser();
    return [baseUseSelector(selectMemberCapabilities), loading] as const;
};

/** {@link selectMemberAddressRules}, and whether what it reads is loading: the capabilities' data and the custom domains. */
export const useMemberAddressRules = () => {
    const [, loadingCapabilities] = useMemberCapabilities();
    const [, loadingCustomDomains] = useCustomDomains();
    return [baseUseSelector(selectMemberAddressRules), loadingCapabilities || loadingCustomDomains] as const;
};
