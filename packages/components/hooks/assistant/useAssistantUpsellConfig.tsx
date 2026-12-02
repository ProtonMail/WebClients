import { useAllSubscriptions } from '@proton/account/allSubscriptions/hooks';
import { useUser } from '@proton/account/user/hooks';
import type { OpenCallbackProps } from '@proton/payments-hooks/subscription/subscriptionModalTypes';
import { ADDON_PREFIXES } from '@proton/payments/core/constants';
import { getSubscriptionSupportingAddon } from '@proton/payments/core/plan/addons';
import { SelectedPlan } from '@proton/payments/core/subscription/selected-plan';
import { SUBSCRIPTION_STEPS } from '@proton/payments/core/subscription/subscription-modal-constants';
import type { Plan } from '@proton/shared/lib/payments/plan/interface';
import { useFlag } from '@proton/unleash/useFlag';

import { getAssistantUpsellConfigPlanAndCycle } from './assistantUpsellConfig';

interface Props {
    upsellRef: string;
    downgradeRef?: string;
    plans: Plan[];
}

const useAssistantUpsellConfig = ({ upsellRef, plans }: Props) => {
    const [user] = useUser();
    const [subscriptions = []] = useAllSubscriptions();
    const scribeToLumo = useFlag('ScribeToLumo');
    const isOrgAdmin = user.isAdmin;

    const subscriptionToExtend = getSubscriptionSupportingAddon(
        subscriptions,
        scribeToLumo ? ADDON_PREFIXES.LUMO : ADDON_PREFIXES.SCRIBE
    );
    if (!subscriptionToExtend) {
        return { assistantUpsellConfig: undefined };
    }

    const selectedPlan = SelectedPlan.createFromSubscription(
        subscriptionToExtend.UpcomingSubscription ?? subscriptionToExtend,
        plans
    );

    const assistantUpsellConfig: OpenCallbackProps = {
        ...getAssistantUpsellConfigPlanAndCycle(user, isOrgAdmin, selectedPlan, scribeToLumo),
        upsellRef,
        cycle: selectedPlan.cycle,
        planIDs: selectedPlan.planIDs,
        mode: 'upsell-modal',
        step: SUBSCRIPTION_STEPS.CHECKOUT,
        disablePlanSelection: true,
    };

    return { assistantUpsellConfig };
};

export default useAssistantUpsellConfig;
