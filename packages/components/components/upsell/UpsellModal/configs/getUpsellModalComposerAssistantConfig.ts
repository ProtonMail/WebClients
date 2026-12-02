import { c } from 'ttag';

import { memberThunk } from '@proton/account/member';
import { organizationThunk } from '@proton/account/organization';
import { ADDON_PREFIXES, CYCLE, PLANS } from '@proton/payments/core/constants';
import { getSubscriptionSupportingAddon } from '@proton/payments/core/plan/addons';
import { SelectedPlan } from '@proton/payments/core/subscription/selected-plan';
import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { getPlanOrAppNameText } from '@proton/shared/lib/i18n/ttag';
import { isOrganization, isSuperAdmin } from '@proton/shared/lib/organization/helper';

import { getAssistantUpsellConfigPlanAndCycle } from '../../../../hooks/assistant/assistantUpsellConfig';
import { getIsB2CUserAbleToRunScribe } from '../../modals/ComposerAssistantUpsellModal.helpers';
import { UpsellModalComposerAssistantSubmitButton } from '../components/UpsellModalSubmitButtons';
import { getUpsellModalFooterText } from '../helpers/getUpsellModalFooterText';
import { getUpsellPlanMonthlyPrice } from '../helpers/getUpsellPlanMonthlyPrice';
import type { UpsellModalConfigCase } from '../interface';

export const getUpsellModalComposerAssistantConfig: UpsellModalConfigCase = async ({
    currency,
    dispatch,
    getFlag,
    paymentsApi,
    plans,
    subscriptions,
    user,
}) => {
    const [organization, member] = await Promise.all([dispatch(organizationThunk()), dispatch(memberThunk())]);
    const isB2CUser = getIsB2CUserAbleToRunScribe(subscriptions, organization, member);
    const isOrgUser = isOrganization(organization) && !isSuperAdmin(member ? [member] : []);
    const scribeToLumo = getFlag('ScribeToLumo');
    const submitText = scribeToLumo
        ? getPlanOrAppNameText(LUMO_SHORT_APP_NAME)
        : c('Action').t`Get the writing assistant`;

    /** B2C user is upsell to Lumo plan (or Duo when the rebrand is disabled) */
    if (isB2CUser) {
        const planIDs = scribeToLumo ? { [PLANS.LUMO]: 1 } : { [PLANS.DUO]: 1 };
        const cycle = CYCLE.YEARLY;
        const monthlyPrice = await getUpsellPlanMonthlyPrice({
            currency,
            cycle,
            paymentsApi,
            planIDs,
            plans,
        });

        return {
            planIDs,
            cycle,
            submitText,
            footerText: getUpsellModalFooterText({ planIDs, monthlyPrice: monthlyPrice.regularPrice, currency }),
        };
    }

    // For b2b we don't display the price in the footer
    const subscriptionToExtend = getSubscriptionSupportingAddon(
        subscriptions,
        scribeToLumo ? ADDON_PREFIXES.LUMO : ADDON_PREFIXES.SCRIBE
    );
    const assistantUpsellConfig =
        subscriptionToExtend &&
        getAssistantUpsellConfigPlanAndCycle(
            user,
            user.isAdmin,
            SelectedPlan.createFromSubscription(
                subscriptionToExtend.UpcomingSubscription ?? subscriptionToExtend,
                plans
            ),
            scribeToLumo
        );

    if (assistantUpsellConfig?.planIDs && assistantUpsellConfig.cycle) {
        const { planIDs, cycle, minimumCycle, maximumCycle } = assistantUpsellConfig;

        return {
            planIDs,
            cycle,
            configOverride: (config) => {
                config.minimumCycle = minimumCycle;
                config.maximumCycle = maximumCycle;
            },
            // No footer text for b2b users
            footerText: null,
            // Custom submit button for b2b org users
            // Price displayed for B2B
            submitText: isOrgUser ? UpsellModalComposerAssistantSubmitButton : submitText,
        };
    }

    throw new Error('No upsell config found');
};
