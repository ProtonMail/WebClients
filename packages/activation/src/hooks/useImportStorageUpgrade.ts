import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import { useOptionalSubscriptionModalRaw } from '@proton/components/containers/payments/subscription/subscriptionModalContext';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';

/**
 * Opens the plan selection to get more storage for an import: the subscription modal when the app provides one,
 * the upgrade page otherwise.
 */
export const useImportStorageUpgrade = () => {
    const settingsLink = useSettingsLink();
    const openSubscriptionModal = useOptionalSubscriptionModalRaw();

    return () => {
        if (openSubscriptionModal) {
            void openSubscriptionModal({
                step: SUBSCRIPTION_STEPS.PLAN_SELECTION,
            });
            return;
        }
        settingsLink('/upgrade');
    };
};
