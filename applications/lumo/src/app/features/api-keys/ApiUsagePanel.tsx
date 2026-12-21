import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { useUser } from '@proton/account/user/hooks';
import { canSeeBalance } from '@proton/lumo-usage/apiKeysHelpers';
import { canChargeAutoTopUp, getCanManageLumoBalance } from '@proton/lumo-usage/balanceSettings';
import { useFlag } from '@proton/unleash/useFlag';

import { useLumoPlan } from '../../hooks/useLumoPlan';
import { useDebugApiOrganizationMemberView, useDebugApiOrganizationView } from '../../services/apiUsageDebugStore';
import { isNativeMobileApp } from '../../util/userAgent';
import { ApiUsageDashboard } from './ApiUsageDashboard';
import { useCanBuyLumoCredits } from './useCanBuyLumoCredits';

import './ApiKeysPanel.scss';

export const ApiUsagePanel = () => {
    const { isOrgAdmin, userIsMember } = useLumoPlan();
    const [user] = useUser();
    const [member, memberLoading] = useMember();
    const [entitlements] = useEntitlementChecksForOrgAndUser();
    const [paymentMethods] = usePaymentMethods();
    const showAutoTopUp = useFlag('LumoAllowAutomaticCreditTopUps');
    const canTopUp = useCanBuyLumoCredits();
    const debugOrganizationView = useDebugApiOrganizationView();
    const debugOrganizationMemberView = useDebugApiOrganizationMemberView();
    const effectiveOrgAdmin = isOrgAdmin || debugOrganizationView;
    const isOrgMember = debugOrganizationMemberView || (!effectiveOrgAdmin && userIsMember);
    // Store rules forbid the native apps from offering web purchases.
    const isWebPurchaseEnabled = !isNativeMobileApp();

    // Until the member loads, whether the user pays (and may read the balance) is unknown.
    if (memberLoading) {
        return <p className="m-0 lumo-color-glyph-mid">{c('collider_2025: Info').t`Loading…`}</p>;
    }

    return (
        <ApiUsageDashboard
            isOrgAdmin={effectiveOrgAdmin}
            showBalance={canSeeBalance(isOrgMember, member)}
            canManageBalance={
                isWebPurchaseEnabled &&
                getCanManageLumoBalance({ canPay: user.canPay, member, hasLumoCredits: entitlements.hasLumoCredits })
            }
            canChargeAutoTopUp={canChargeAutoTopUp(paymentMethods)}
            showAutoTopUp={showAutoTopUp}
            canTopUp={isWebPurchaseEnabled && canTopUp}
            isChatBilled={entitlements.isLumoApiB2B}
        />
    );
};
