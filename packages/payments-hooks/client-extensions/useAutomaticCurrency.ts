import { usePaymentStatus } from '@proton/account/paymentStatus/hooks';
import { usePlans } from '@proton/account/plans/hooks';
import { useUser } from '@proton/account/user/hooks';
import { getPreferredCurrency } from '@proton/payments/core/currencies';

import { useMultiSubscriptionContextWithLoading } from '../react-extensions/useMultiSubscriptionContextWithLoading';

export const useAutomaticCurrency = () => {
    const [user, userLoading] = useUser();
    const [multiSubscriptionContext, loadingMultiSubscriptionContext] = useMultiSubscriptionContextWithLoading();
    const [plans, plansLoading] = usePlans();
    const [status, statusLoading] = usePaymentStatus();

    const loading = userLoading || loadingMultiSubscriptionContext || plansLoading || statusLoading;

    const currency = getPreferredCurrency({
        user,
        plans: plans?.plans,
        paymentStatus: status,
        multiSubscriptionContext,
    });

    return [currency, loading] as const;
};
