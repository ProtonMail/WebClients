import { useOrganization } from '@proton/account/organization/hooks';

import { getApiAccessHint, getMemberApiAccess } from './apiUsage';
import { useMembersLumoApi } from './useMembersLumoApi';

/**
 * Who in the organization may use the Lumo API, and changing it. While the organization has the API turned off,
 * everyone shows as off, and `hint` says why the toggles can't be used.
 */
export const useApiMemberAccess = () => {
    const [organization, isLoadingOrganization] = useOrganization();
    const membersLumoApi = useMembersLumoApi();
    const isOrganizationApiEnabled = !!organization?.Settings.LumoApiEnabled;

    return {
        enabledByMemberId: getMemberApiAccess(membersLumoApi.enabledByMemberId, isOrganizationApiEnabled),
        hint: getApiAccessHint({ isOrganizationApiEnabled, error: membersLumoApi.error }),
        isLoadingOrganization,
        setApiAccess: membersLumoApi.setApiAccess,
        setApiAccessForEveryone: membersLumoApi.setApiAccessForEveryone,
    };
};
