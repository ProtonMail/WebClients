import { usePreviousSubscription } from '@proton/account/previousSubscription/hooks';
import { useUser } from '@proton/account/user/hooks';
import type { Cycle } from '@proton/payments/core/interface';
import type { APP_NAMES } from '@proton/shared/lib/constants';
import { isElectronApp, isTauriApp } from '@proton/shared/lib/helpers/desktop';
import type { Audience } from '@proton/shared/lib/interfaces/Subscription';
import { useFlag } from '@proton/unleash/useFlag';
import { useVariant } from '@proton/unleash/useVariant';

import {
    getIsUpgradePageMailPlusMonthlyFirst,
    getUpgradePageMailPlusMonthlyConfig,
} from './getUpgradePageMailPlusMonthly';

interface Args {
    app: APP_NAMES;
    linkPlan: string | undefined;
    linkCycle: Cycle | undefined;
    initialAudience: Audience;
}

/** Upgrade page Mail Plus monthly experiment: the MailPlusMonthlyFirst config, or undefined for today's page */
export const useUpgradePageMailPlusMonthlyExperiment = ({ app, linkPlan, linkCycle, initialAudience }: Args) => {
    const isEnabled = useFlag('UpgradePageMailPlusMonthlyExperiment');
    const variant = useVariant('UpgradePageMailPlusMonthlyExperiment');
    const [user] = useUser();
    const [{ hasHadSubscription }, loadingPreviousSubscription] = usePreviousSubscription();

    const isMailPlusMonthlyFirst = getIsUpgradePageMailPlusMonthlyFirst({
        isEnabled,
        variantName: variant.name,
        app,
        isFree: !!user?.isFree,
        isDesktopApp: isElectronApp || isTauriApp,
    });

    return {
        loading: isMailPlusMonthlyFirst && !!loadingPreviousSubscription,
        config: getUpgradePageMailPlusMonthlyConfig({
            isMailPlusMonthlyFirst,
            hasHadSubscription,
            linkPlan,
            linkCycle,
            initialAudience,
        }),
    };
};
