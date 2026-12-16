import type { UpgradePageMailPlusMonthlyConfig } from '@proton/components/containers/payments/subscription/PlanSelection';
import { COUPON_CODES, CYCLE, DEFAULT_CYCLE, PLANS } from '@proton/payments/core/constants';
import type { Cycle, PlanIDs } from '@proton/payments/core/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { APPS } from '@proton/shared/lib/constants';
import { Audience } from '@proton/shared/lib/interfaces/Subscription';

/**
 * Upgrade page experiment UpgradePageMailPlusMonthlyExperiment: only free users of the Mail and Calendar account
 * dashboards on the web who are in the MailPlusMonthlyFirst variant get it. Flag off, Control, `disabled` or an unknown variant name keep
 * today's page.
 */
export const getIsUpgradePageMailPlusMonthlyFirst = ({
    isEnabled,
    variantName,
    app,
    isFree,
    isDesktopApp,
}: {
    isEnabled: boolean;
    variantName: string | undefined;
    app: APP_NAMES;
    isFree: boolean;
    isDesktopApp: boolean;
}): boolean => {
    return (
        isEnabled &&
        variantName === 'MailPlusMonthlyFirst' &&
        (app === APPS.PROTONMAIL || app === APPS.PROTONCALENDAR) &&
        isFree &&
        !isDesktopApp
    );
};

export const getUpgradePageMailPlusMonthlyConfig = ({
    isMailPlusMonthlyFirst,
    hasHadSubscription,
    linkPlan,
    linkCycle,
    initialAudience,
}: {
    isMailPlusMonthlyFirst: boolean;
    hasHadSubscription: boolean;
    linkPlan: string | undefined;
    linkCycle: Cycle | undefined;
    initialAudience: Audience;
}): UpgradePageMailPlusMonthlyConfig | undefined => {
    if (!isMailPlusMonthlyFirst) {
        return undefined;
    }

    const recommendMailPlusMonthly = !linkPlan && !linkCycle;

    return {
        recommendMailPlusMonthly,
        // Same rule as today's $1 Mail Plus offer (getUpsellModalFreeUserConfig.tsx): only users who never subscribed
        promoCoupon: hasHadSubscription ? undefined : COUPON_CODES.TRYMAILPLUS0724,
        // A link's cycle only turns the recommendation off: the page then opens on the default cycle, as in Control
        initialCycle: recommendMailPlusMonthly && initialAudience === Audience.B2C ? CYCLE.MONTHLY : undefined,
    };
};

/**
 * Until the user picks a billing period, Individual opens on 1 month and Families and Business on today's default.
 */
export const getUpgradePageMailPlusMonthlyCycleForAudience = ({
    config,
    audience,
    hasPickedCycle,
}: {
    config: UpgradePageMailPlusMonthlyConfig | undefined;
    audience: Audience;
    hasPickedCycle: boolean;
}): Cycle | undefined => {
    if (!config?.recommendMailPlusMonthly || hasPickedCycle) {
        return undefined;
    }
    return audience === Audience.B2C ? CYCLE.MONTHLY : DEFAULT_CYCLE;
};

export const getUpgradePageMailPlusMonthlyCheckoutCoupon = ({
    config,
    planIDs,
    cycle,
}: {
    config: UpgradePageMailPlusMonthlyConfig | undefined;
    planIDs: PlanIDs;
    cycle: Cycle;
}): COUPON_CODES | undefined => {
    if (!planIDs[PLANS.MAIL] || cycle !== CYCLE.MONTHLY) {
        return undefined;
    }
    return config?.promoCoupon;
};
