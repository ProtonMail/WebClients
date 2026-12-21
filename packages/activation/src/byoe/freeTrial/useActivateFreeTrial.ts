import { useApi } from '@proton/app-context/useApi';
import { useConfig } from '@proton/app-context/useConfig';
import type { ProductParam } from '@proton/shared/lib/apps/product';
import type { APP_NAMES } from '@proton/shared/lib/constants';

import { activateFreeTrial } from './activateFreeTrial';
import type { ActivateFreeTrial } from './types';

/**
 * The activation bound to the running app: starts the mail import trial once the card form handed over the
 * verified payment token. The caller decides what to do when it rejects (the card step shows the error).
 */
export const useActivateFreeTrial = (app: ProductParam): ActivateFreeTrial => {
    const api = useApi();
    const { APP_NAME } = useConfig();

    return (payment) => activateFreeTrial(api, APP_NAME as APP_NAMES, app)(payment);
};
