import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { getCanBuyLumoCredits } from '@proton/lumo-usage/balanceSettings';

import { useLumoFlags } from '../../hooks/useLumoFlags';

export const useCanBuyLumoCredits = () => {
    const { allowPurchasingCredits } = useLumoFlags();
    const [member] = useMember();
    const [entitlements] = useEntitlementChecksForOrgAndUser();

    return getCanBuyLumoCredits({ allowPurchasingCredits, member, hasLumoCredits: entitlements.hasLumoCredits });
};
