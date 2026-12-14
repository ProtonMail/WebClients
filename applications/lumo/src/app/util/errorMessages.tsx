import { c } from 'ttag';

import { LUMO_SHORT_APP_NAME } from '@proton/shared/lib/constants';

import type { ModelTier } from '../providers/modelTierConstants';
import { LUMO_USER_TYPE } from '../types';
import type { LumoRemainingLimits } from '../types-api';

// const UpgradeLumoLink = () => {
//     return (
//         <SettingsLink path="/signup">{c('collider_2025: Upsell')
//             .t`upgrade to ${LUMO_SHORT_APP_NAME} Plus`}</SettingsLink>
//     );
// };

// export const getErrorMessage = (errorType: LUMO_API_ERRORS, userType: LUMO_USER_TYPE) => {
//     if (errorType === LUMO_API_ERRORS.HIGH_DEMAND) {
//         if (userType === LUMO_USER_TYPE.GUEST || userType === LUMO_USER_TYPE.FREE) {
//             return c('collider_2025: Error')
//                 .jt`Due to high demand, ${LUMO_SHORT_APP_NAME} is taking longer than usual to respond. Try again later or, to enjoy priority access, ${UpgradeLumoLink}.`;
//         } else {
//             return c('collider_2025: Error')
//                 .t`Due to high demand, ${LUMO_SHORT_APP_NAME} is taking longer than usual to respond to your message. For priority access to the service consider upgrading to ${LUMO_SHORT_APP_NAME} Plus or please try again later.`;
//         }
//     }
//     if (errorType === LUMO_API_ERRORS.CONTEXT_WINDOW_EXCEEDED) {
//         return c('collider_2025: Error')
//             .t`Looks like this conversation is getting pretty long. To keep responses as accurate and helpful as possible we recommend starting a new chat.`;
//     }

//     throw new Error('Unknown error type');
// };

interface ExceedTierErrorOptions {
    /** With the Lumo 2026 plans, Lumo Plus has chat limits too, so the free upsell can't promise unlimited chats. */
    isLumoPlans2026?: boolean;
}

export const getExceedTierErrorMessage = (
    userType: LUMO_USER_TYPE,
    { isLumoPlans2026 = false }: ExceedTierErrorOptions = {}
) => {
    if (userType === LUMO_USER_TYPE.GUEST) {
        return c('collider_2025: Error')
            .t`Sign up for free to continue chatting and unlock access to chat history, starred chats, and more features.`;
    }
    if (userType === LUMO_USER_TYPE.FREE) {
        if (isLumoPlans2026) {
            return c('collider_2025: Error')
                .t`Upgrade to ${LUMO_SHORT_APP_NAME} Plus for higher chat limits, extended history, access to advanced AI models, and more.`;
        }
        return c('collider_2025: Error')
            .t`Upgrade to ${LUMO_SHORT_APP_NAME} Plus for unlimited chats, extended history, access to advanced AI models, and more.`;
    }
    // Paid plans have chat limits too with the Lumo 2026 plans. The composer replaces this with getPaidLimitMessage.
    return c('collider_2025: Error').t`You've reached your limit for now. Try again later.`;
};

interface PaidLimitMessageOptions {
    /** The organization's admin decides the plan, so point there instead of a purchase. */
    askAdmin: boolean;
    /** The model the composer already moved the user to because it still has messages. */
    switchedTo?: string;
    /** Another model that still has messages, when the composer didn't switch (Apertus keeps its selection). */
    canSwitchTo?: string;
}

/**
 * The message under "You've reached your {model} limit" for a paid user with no higher plan to buy here: Lumo Ultra,
 * a plan bought in an app store, or a seat their admin manages. No numbers and no reset time, on purpose.
 */
export const getPaidLimitMessage = ({ askAdmin, switchedTo, canSwitchTo }: PaidLimitMessageOptions) => {
    if (switchedTo) {
        // translator: ${switchedTo} is the AI model that still has messages left, such as "Lumo 2.0 Lite".
        const switched = c('collider_2025: Error Message')
            .t`We've switched you to ${switchedTo}, which is still available.`;
        if (askAdmin) {
            return `${switched} ${c('collider_2025: Error Message').t`Talk to your admin about a higher plan.`}`;
        }
        return switched;
    }
    if (canSwitchTo) {
        if (askAdmin) {
            // translator: ${canSwitchTo} is the AI model that still has messages left, such as "Lumo 2.0 Max".
            return c('collider_2025: Error Message')
                .t`Switch to ${canSwitchTo}, try again later, or talk to your admin about a higher plan.`;
        }
        // translator: ${canSwitchTo} is the AI model that still has messages left, such as "Lumo 2.0 Max".
        return c('collider_2025: Error Message').t`Switch to ${canSwitchTo} or try again later.`;
    }
    if (askAdmin) {
        return c('collider_2025: Error Message').t`Try again later, or talk to your admin about a higher plan.`;
    }
    return c('collider_2025: Error Message').t`Try again later.`;
};

export const getExceededTierErrorTitle = (
    remainingLimits?: LumoRemainingLimits | null,
    selectedModelTier?: ModelTier
) => {
    if (selectedModelTier === 'apertus-15' && remainingLimits?.lite === 0) {
        return c('collider_2025: Error Title').t`You've reached your Apertus 1.5 limit`;
    }
    if (selectedModelTier === 'lumo-lite' && remainingLimits?.lite === 0) {
        return c('collider_2025: Error Title').t`You've reached your ${LUMO_SHORT_APP_NAME} 2.0 Lite limit`;
    }
    if (selectedModelTier === 'lumo-max' && remainingLimits?.max === 0) {
        return c('collider_2025: Error Title').t`You've reached your ${LUMO_SHORT_APP_NAME} 2.0 Max limit`;
    }

    return c('collider_2025: Error Title').t`You've reached a model limit`;
};

export const getGenerationRejectedErrorMessage = (userType: LUMO_USER_TYPE) => {
    if (userType === LUMO_USER_TYPE.GUEST || userType === LUMO_USER_TYPE.FREE) {
        return c('collider_2025: Error Message')
            .t`If retrying doesn't work, check back later or consider upgrading to ${LUMO_SHORT_APP_NAME} Plus to jump to the front of the line during peak times.`;
    }
    return c('collider_2025: Error Message')
        .t`If retrying doesn't work, check back in a few minutes. In the meantime, we are doing our best to ensure your experience goes smoothly.`;
};

export const getHighDemandErrorMessage = (userType: LUMO_USER_TYPE) => {
    if (userType === LUMO_USER_TYPE.GUEST || userType === LUMO_USER_TYPE.FREE) {
        return c('collider_2025: Error Message')
            .t`We're experiencing unusually high demand. If retrying doesn't work, check back in a few minutes or upgrade for priority access to ${LUMO_SHORT_APP_NAME}.`;
    }
    return c('collider_2025: Error Message')
        .t`If retrying doesn't work, check back in a few minutes. In the meantime, we are doing our best to ensure your experience goes smoothly.`;
};
