import { useUnleashClient } from '@unleash/proxy-client-react';

import { extractSubscriptionSearchParams } from '@proton/payments/core/subscription/search-params';
import { getUnleashReadyPromise } from '@proton/unleash/getUnleashReadyPromise';
import { useFlag } from '@proton/unleash/useFlag';
import noop from '@proton/utils/noop';

const OFFERS_FLAG_MAX_WAIT_MS = 5000;

export const useSubscriptionSearchParams = (search: string | URLSearchParams) => {
    const isOffersEnabled = useFlag('PaymentsOffers');
    const params = extractSubscriptionSearchParams(search);

    return { ...params, offer: isOffersEnabled ? params.offer : undefined };
};

export const useGetIsOffersEnabled = () => {
    const unleashClient = useUnleashClient();

    return async () => {
        await getUnleashReadyPromise(unleashClient, OFFERS_FLAG_MAX_WAIT_MS).catch(noop);
        return unleashClient.isEnabled('PaymentsOffers');
    };
};
