import { useCanUpdateBilling } from '@proton/account/userPermissions/hooks';
import { useConfig } from '@proton/app-context/useConfig';
import { useSubscriptionModal } from '@proton/payments-hooks/subscription/subscriptionModalContext';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import { type APP_NAMES, SHARED_UPSELL_PATHS, UPSELL_COMPONENT } from '@proton/shared/lib/constants';
import { getUpsellRefFromApp } from '@proton/shared/lib/helpers/ref';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';

interface Props {
    app: APP_NAMES;
    variant: 'user' | 'organization';
}

/** Opens the upgrade modal for Sentinel. `canUpgrade` is false for users who can't change the plan */
export const useSentinelUpgrade = ({ app, variant }: Props) => {
    const [canUpdateBilling] = useCanUpdateBilling();
    const { APP_NAME } = useConfig();
    const [openSubscriptionModal, loadingSubscriptionModal] = useSubscriptionModal();

    const upgrade = () => {
        const upsellRef = getUpsellRefFromApp({
            app: APP_NAME,
            feature: variant === 'user' ? SHARED_UPSELL_PATHS.SENTINEL : SHARED_UPSELL_PATHS.SENTINEL_B2B,
            component: UPSELL_COMPONENT.BUTTON,
            fromApp: app,
        });
        void openSubscriptionModal({
            step: SUBSCRIPTION_STEPS.PLAN_SELECTION,
            mode: 'upsell-modal',
            defaultAudience: variant === 'user' ? Audience.B2C : Audience.B2B,
            upsellRef,
        });
    };

    return { canUpgrade: Boolean(canUpdateBilling), upgrade, loading: loadingSubscriptionModal };
};
