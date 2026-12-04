import { useState } from 'react';

import { c } from 'ttag';

import { PLANS, PLAN_NAMES } from '@proton/payments/core/constants';
import { LUMO_UPSELL_PATHS } from '@proton/shared/lib/constants';

import type { LumoTier } from '../../features/plan/lumoTier';
import { useLumoPlanOptions } from '../../features/plan/useLumoPlanOptions';
import { useLumoPlan } from '../../hooks/useLumoPlan';
import { isLimitExhausted, useRemainingLimits } from '../../services/usageLimitsStore';
import { ComposerMode } from '../../types';
import UpsellCard from '../../upsells/components/UpsellCard';
import { LumoIcon } from '../LumoIcon/LumoIcon';

const DISMISS_STORAGE_KEY = 'lumo-image-limit-upsell-dismissed';

const hasDismissedImageLimitUpsell = () => {
    try {
        return sessionStorage.getItem(DISMISS_STORAGE_KEY) === '1';
    } catch {
        return false;
    }
};

const markImageLimitUpsellDismissed = () => {
    try {
        sessionStorage.setItem(DISMISS_STORAGE_KEY, '1');
    } catch {
        // sessionStorage can be unavailable; the card then only stays dismissed until the composer remounts.
    }
};

/** The plans the card names as the user's own; other tiers are "your plan". */
const CURRENT_PLAN_NAMES: Partial<Record<LumoTier, string>> = {
    basic: PLAN_NAMES[PLANS.LUMO_BASIC],
    plus: PLAN_NAMES[PLANS.LUMO],
};

interface ImageLimitUpsellCopyInput {
    tier: LumoTier;
    /** The plan the Upgrade button sells, such as Lumo Ultra for Plus subscribers. */
    upgradePlanName: string;
}

export const getImageLimitUpsellCopy = ({ tier, upgradePlanName }: ImageLimitUpsellCopyInput) => {
    const currentPlanName = CURRENT_PLAN_NAMES[tier];
    // translator: Title of the card shown when the user has used all the image generations of their plan.
    const errorTitle = c('collider_2025:Title').t`You've reached your image limit`;
    if (currentPlanName) {
        // translator: Image limit card. ${currentPlanName} is the user's plan (Lumo Basic or Lumo Plus); ${upgradePlanName} is the plan sold, e.g. "Lumo Ultra".
        const errorMessage = c('collider_2025:Info')
            .t`You've used the image generations included in ${currentPlanName}. Upgrade to ${upgradePlanName} for more.`;
        return { errorTitle, errorMessage };
    }
    // translator: Image limit card. ${upgradePlanName} is the plan sold, e.g. "Lumo Plus".
    const errorMessage = c('collider_2025:Info')
        .t`You've used the image generations included in your plan. Upgrade to ${upgradePlanName} for more.`;
    return { errorTitle, errorMessage };
};

interface Props {
    composerMode: ComposerMode;
}

/**
 * Image quota notice shown above the composer once the plan's images are used up. When a higher-quota plan can
 * be bought, the notice offers Lumo Plus for free users, then the next plan up from the user's offer.
 * Upgrade opens the plan cards. Dismissing hides it for the rest of the browser session.
 */
export const ComposerImageLimitUpsell = ({ composerMode }: Props) => {
    const remainingLimits = useRemainingLimits();
    const { lumoTier, isGuest, canShowLumoUpsellFree } = useLumoPlan();
    const { upgradePlanName } = useLumoPlanOptions();
    const [isDismissed, setIsDismissed] = useState(hasDismissedImageLimitUpsell);

    // With LumoPlans2026 on the web, the plan comes from the offer; before it, only free users were sold Lumo Plus.
    const planSold = upgradePlanName ?? (canShowLumoUpsellFree ? PLAN_NAMES[PLANS.LUMO] : undefined);

    if (!isLimitExhausted(remainingLimits?.images)) {
        return null;
    }

    if (isGuest || !planSold) {
        return (
            <output className="flex items-center gap-2 mb-2 px-3 py-2 radius-12 lumo-body-small lumo-bg-notice">
                <LumoIcon name="Info" size={16} className="shrink-0 lumo-color-glyph-brand-text" />
                <span>{c('collider_2025:Title').t`You've reached your image limit`}</span>
            </output>
        );
    }

    if (isDismissed) {
        return null;
    }

    return (
        <UpsellCard
            inlineLayout
            showSadCat={composerMode !== ComposerMode.NEW_CONVERSATION}
            error={getImageLimitUpsellCopy({ tier: lumoTier, upgradePlanName: planSold })}
            feature={LUMO_UPSELL_PATHS.COMPOSER_IMAGE_SELECTOR}
            onDismiss={() => {
                markImageLimitUpsellDismissed();
                setIsDismissed(true);
            }}
        />
    );
};
