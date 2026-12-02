import { type ADDON_NAMES, CYCLE } from '@proton/payments/core/constants';
import type { AmountAndCurrency } from '@proton/payments/core/interface';
import { getPlanName } from '@proton/payments/core/subscription/helpers';
import type { FullPlansMap, Subscription } from '@proton/payments/core/subscription/interface';
import type { Member } from '@proton/shared/lib/interfaces/Member';
import type { Organization } from '@proton/shared/lib/interfaces/Organization';
import { isOrganization, isSuperAdmin } from '@proton/shared/lib/organization/helper';

import { B2C_PLANS_SUPPORTING_SCRIBE } from '../../../helpers/assistant';

export const getAIAddonMonthlyPrice = (
    plansMap: FullPlansMap,
    addonPlanName: ADDON_NAMES
): AmountAndCurrency | null => {
    const addonPlan = plansMap[addonPlanName];
    if (!addonPlan) {
        return null;
    }
    const yearlyPrice = addonPlan.Pricing[CYCLE.YEARLY];
    if (!yearlyPrice) {
        return null;
    }
    const monthlyPrice = yearlyPrice / 12;

    return {
        Amount: monthlyPrice,
        Currency: addonPlan.Currency,
    };
};

export const getIsB2CUserAbleToRunScribe = (
    subscriptions: Subscription[],
    organization: Organization | undefined,
    member: Member | undefined
) => {
    const isOrgUser = isOrganization(organization) && !isSuperAdmin(member ? [member] : []);
    if (isOrgUser) {
        return false;
    }

    if (subscriptions.length === 0) {
        return true;
    }

    return subscriptions.some((subscription) => {
        const planName = getPlanName(subscription);
        return planName !== undefined && B2C_PLANS_SUPPORTING_SCRIBE.includes(planName);
    });
};
