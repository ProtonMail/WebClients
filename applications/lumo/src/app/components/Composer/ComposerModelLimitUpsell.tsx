import { useCallback, useState } from 'react';

import { c } from 'ttag';

import { useFlag } from '@proton/unleash/useFlag';

import { useLumoPlanOptions } from '../../features/plan/useLumoPlanOptions';
import { useLumoPlan } from '../../hooks/useLumoPlan';
import { getSelectedModelTier, useModelTier } from '../../providers/ModelTierProvider';
import { useLumoSelector } from '../../redux/hooks';
import { selectTierErrors } from '../../redux/slices/meta/errors';
import {
    getDismissibleExhaustedModel,
    isModelTierLimitExhausted,
    shouldShowLimitUpsell,
    useExhaustedLimitNotice,
    useRemainingLimits,
} from '../../services/usageLimitsStore';
import { ComposerMode } from '../../types';
import UpsellCard from '../../upsells/components/UpsellCard';
import { getExceedTierErrorMessage, getExceededTierErrorTitle, getPaidLimitMessage } from '../../util/errorMessages';
import {
    type ExhaustedModel,
    hasDismissedModelLimitUpsell,
    markModelLimitUpsellDismissed,
} from '../../util/modelLimitUpsellStorage';
import { getModelDisplayName } from '../../util/modelTierDisplay';

interface Props {
    composerMode: ComposerMode;
}

/**
 * Model quota upsell shown after a chat-model pool is exhausted.
 * Rendered from ComposerComponent so every composer surface gets consistent limit UX.
 */
export const ComposerModelLimitUpsell = ({ composerMode }: Props) => {
    const tierErrors = useLumoSelector(selectTierErrors);
    const { hasLumoPlus, lumoUserType } = useLumoPlan();
    const { upgradePlanName, upgradeAction } = useLumoPlanOptions();
    const isLumoPlans2026 = useFlag('LumoPlans2026');
    const { modelTier } = useModelTier();
    const selectedModelTier = getSelectedModelTier(modelTier);
    const remainingLimits = useRemainingLimits();
    const exhaustedLimitNotice = useExhaustedLimitNotice();
    // A paid seat with no higher plan sold here (Ultra, app store, admin-managed) still gets the card, without an offer.
    const isPaidWithoutOffer = hasLumoPlus && !upgradePlanName;
    const showLimitUpsell =
        exhaustedLimitNotice !== null &&
        (upgradePlanName || isPaidWithoutOffer
            ? isModelTierLimitExhausted(exhaustedLimitNotice.modelTier, remainingLimits)
            : shouldShowLimitUpsell(
                  remainingLimits,
                  tierErrors.length > 0,
                  hasLumoPlus,
                  exhaustedLimitNotice.modelTier
              ));
    const dismissibleModel = getDismissibleExhaustedModel(remainingLimits);
    const [dismissedModels, setDismissedModels] = useState<Set<ExhaustedModel>>(
        () => new Set((['lite', 'max'] as ExhaustedModel[]).filter(hasDismissedModelLimitUpsell))
    );
    const isDismissed = dismissibleModel !== undefined && dismissedModels.has(dismissibleModel);

    const handleDismiss = useCallback(() => {
        if (!dismissibleModel) {
            return;
        }

        markModelLimitUpsellDismissed(dismissibleModel);
        setDismissedModels((current) => new Set(current).add(dismissibleModel));
    }, [dismissibleModel]);

    if (!showLimitUpsell || isDismissed) {
        return null;
    }

    const selectedModelLabel = getModelDisplayName(selectedModelTier);
    const hasSwitched =
        !isModelTierLimitExhausted(selectedModelTier, remainingLimits) &&
        selectedModelTier !== exhaustedLimitNotice.modelTier;
    const errorTitle = getExceededTierErrorTitle(remainingLimits, exhaustedLimitNotice.modelTier);

    const getErrorMessage = () => {
        if (isPaidWithoutOffer) {
            // The composer usually switches by itself; Apertus keeps its selection when the Lite pool runs out, so
            // the other model can still be there to switch to.
            const otherTier = exhaustedLimitNotice.limitCategory === 'max' ? 'lumo-lite' : 'lumo-max';
            const canSwitchTo =
                !hasSwitched && !isModelTierLimitExhausted(otherTier, remainingLimits)
                    ? getModelDisplayName(otherTier)
                    : undefined;
            return getPaidLimitMessage({
                askAdmin: upgradeAction === 'admin',
                switchedTo: hasSwitched ? selectedModelLabel : undefined,
                canSwitchTo,
            });
        }

        // translator: ${upgradePlanName} is the higher Lumo tier with a larger message allowance.
        const fallbackUpsellMessage = upgradePlanName
            ? c('collider_2025:Info').t`Upgrade to ${upgradePlanName} for more messages.`
            : tierErrors[0]
              ? getExceedTierErrorMessage(lumoUserType, { isLumoPlans2026 })
              : '';
        if (hasSwitched) {
            // translator: ${selectedModelLabel} is the available model name. ${fallbackUpsellMessage} is a full sentence explaining how to get more messages.
            return c('collider_2025: Error Message')
                .t`We've switched you to ${selectedModelLabel}, which is still available. ${fallbackUpsellMessage}`;
        }
        return fallbackUpsellMessage;
    };

    const error = { errorTitle, errorMessage: getErrorMessage() };

    return (
        <UpsellCard
            showSadCat={composerMode !== ComposerMode.NEW_CONVERSATION}
            error={error}
            onDismiss={dismissibleModel ? handleDismiss : undefined}
        />
    );
};
