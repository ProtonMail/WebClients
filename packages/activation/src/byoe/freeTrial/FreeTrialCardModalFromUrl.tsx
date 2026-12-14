import type { ProductParam } from '@proton/shared/lib/apps/product';

import { FreeTrialCardModal } from './FreeTrialCardModal';
import { activateFreeTrial } from './activateFreeTrial';
import { useBYOEFreeTrial } from './useBYOEFreeTrial';
import { useFreeTrialCardModalFromUrl } from './useFreeTrialCardModalFromUrl';

interface Props {
    app: ProductParam;
}

/** Opens the free trial card modal when the URL carries the `byoe-free-trial` parameter and the trial is available. */
export const FreeTrialCardModalFromUrl = ({ app }: Props) => {
    const { isFreeTrialAvailable } = useBYOEFreeTrial();
    const { isRequested, clearRequest } = useFreeTrialCardModalFromUrl();

    if (!isFreeTrialAvailable || !isRequested) {
        return null;
    }

    return (
        <FreeTrialCardModal
            app={app}
            open
            onClose={clearRequest}
            onNotNow={clearRequest}
            onActivate={async (payment) => {
                await activateFreeTrial(payment);
                clearRequest();
            }}
        />
    );
};
