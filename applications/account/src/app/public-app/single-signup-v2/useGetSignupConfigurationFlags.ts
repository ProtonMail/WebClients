import { useUnleashClient } from '@unleash/proxy-client-react';

import { getUnleashReadyPromise } from '@proton/unleash/getUnleashReadyPromise';
import noop from '@proton/utils/noop';

export const useGetSignupConfigurationFlags = () => {
    const unleashClient = useUnleashClient();

    return async () => {
        await getUnleashReadyPromise(unleashClient).catch(noop);
        return {
            isNewB2BPlanEnabled: unleashClient.isEnabled('NewProtonBusinessBundlePlans'),
            isLumoPlans2026Enabled: unleashClient.isEnabled('LumoPlans2026'),
        };
    };
};
