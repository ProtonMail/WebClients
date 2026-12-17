import { addDays, fromUnixTime, getUnixTime, isAfter, isBefore } from 'date-fns';
import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';

import useAssistantTelemetry from './useAssistantTelemetry';

export const ASSISTANT_TRIAL_TIME_DAYS = 14;

type TrialStatus = 'trial-ongoing' | 'trial-ended' | 'trial-not-started' | 'is-paid' | 'no-trial';

// Prevent multiple starts in case of multiple start calls
let started = false;

export interface AssistantSubscriptionStatus {
    canUseAssistant: boolean;
    trialEndDate: Date | null;
    trialStatus: TrialStatus;
    isAssistantLockedBehindUpsell: boolean;
    start: () => void;
}

const useAssistantSubscriptionStatus = (): AssistantSubscriptionStatus => {
    const [user] = useUser();
    const { createNotification } = useNotifications();
    const { sendFreeTrialStart } = useAssistantTelemetry();
    const scribeToLumo = useFlag(MailFeatureFlag.ScribeToLumo);
    const nowDate = new Date();

    const hasAiAssistantAddon = !!user.NumAI || !!user.NumLumo;
    const trialStartDateFeat = useFeature(FeatureCode.ComposerAssistantTrialStartDate);
    const trialStartDate =
        trialStartDateFeat.feature?.Value && typeof trialStartDateFeat.feature?.Value === 'number'
            ? fromUnixTime(trialStartDateFeat.feature?.Value)
            : null;

    const endDate = trialStartDate ? addDays(trialStartDate, ASSISTANT_TRIAL_TIME_DAYS) : null;

    const trialStatus: TrialStatus = (() => {
        // Free users have no trial period
        if (user.isFree) {
            return 'no-trial';
        }

        if (hasAiAssistantAddon) {
            return 'is-paid';
        }

        if (endDate && isBefore(nowDate, endDate)) {
            return 'trial-ongoing';
        }

        if (endDate && isAfter(nowDate, endDate)) {
            return 'trial-ended';
        }

        return scribeToLumo ? 'no-trial' : 'trial-not-started';
    })();

    const start = async () => {
        if (scribeToLumo) {
            return;
        }

        if (!started && !trialStartDate && !hasAiAssistantAddon) {
            started = true;
            await trialStartDateFeat.update(getUnixTime(new Date()));
            createNotification({
                text: c('Notification').t`Trial started`,
            });
            sendFreeTrialStart();
        }
    };

    const canUseAssistant = hasAiAssistantAddon && trialStatus !== 'trial-ended' && trialStatus !== 'no-trial';

    return {
        canUseAssistant,
        trialEndDate: endDate,
        trialStatus,
        isAssistantLockedBehindUpsell: scribeToLumo && !canUseAssistant,
        start,
    };
};

export default useAssistantSubscriptionStatus;
