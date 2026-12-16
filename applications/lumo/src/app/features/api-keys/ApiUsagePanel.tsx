import { c } from 'ttag';

import { useEntitlementChecksForOrgAndUser } from '@proton/account/entitlementCatalog/hooks';
import { useMember } from '@proton/account/member/hook';
import { usePaymentMethods } from '@proton/account/paymentMethods/hooks';
import { useUser } from '@proton/account/user/hooks';
import { Autopay, PAYMENT_METHOD_TYPES } from '@proton/payments/core/constants';
import type { SavedPaymentMethod } from '@proton/payments/core/interface';
import { MEMBER_SUBSCRIBER } from '@proton/shared/lib/constants';
import { useFlag } from '@proton/unleash/useFlag';

import { useLumoPlan } from '../../hooks/useLumoPlan';
import { useDebugApiOrganizationMemberView, useDebugApiOrganizationView } from '../../services/apiUsageDebugStore';
import { isNativeMobileApp } from '../../util/userAgent';
import { ApiUsageDashboard } from './ApiUsageDashboard';
import { canSeeBalance } from './apiKeysHelpers';
import { useCanBuyLumoCredits } from './useCanBuyLumoCredits';

import './ApiKeysPanel.scss';

const asynchronouslyChargedMethodTypes: SavedPaymentMethod['Type'][] = [
    PAYMENT_METHOD_TYPES.CHARGEBEE_SEPA_DIRECT_DEBIT,
    PAYMENT_METHOD_TYPES.CHARGEBEE_IDEAL,
];

const canChargeAutoTopUp = (paymentMethods: SavedPaymentMethod[] = []) => {
    const defaultMethod = paymentMethods.find((method) => method.IsDefault);
    return (
        !!defaultMethod &&
        !asynchronouslyChargedMethodTypes.includes(defaultMethod.Type) &&
        (!('Autopay' in defaultMethod) || defaultMethod.Autopay === Autopay.ENABLE)
    );
};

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
                user.canPay &&
                member?.Subscriber !== MEMBER_SUBSCRIBER.NON_PAYER &&
                entitlements.hasLumoCredits
            }
            canChargeAutoTopUp={canChargeAutoTopUp(paymentMethods)}
            showAutoTopUp={showAutoTopUp}
            canTopUp={isWebPurchaseEnabled && canTopUp}
            isChatBilled={entitlements.isLumoApiB2B}
        />
    );
};
