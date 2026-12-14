import type { ProductParam } from '@proton/shared/lib/apps/product';

import { FreeTrialCardFlow } from './FreeTrialCardFlow';
import { activateFreeTrial } from './activateFreeTrial';
import { useBYOEFreeTrial } from './useBYOEFreeTrial';
import { useFreeTrialCardModalFromUrl } from './useFreeTrialCardModalFromUrl';

interface Props {
    app: ProductParam;
    onCreateAddress: () => void;
    onGoToInbox: () => void;
}

/** Opens the free trial card modal when the URL carries the `byoe-free-trial` parameter and the trial is available. */
export const FreeTrialCardModalFromUrl = ({ app, onCreateAddress, onGoToInbox }: Props) => {
    const { isFreeTrialAvailable } = useBYOEFreeTrial();
    const { isRequested, clearRequest } = useFreeTrialCardModalFromUrl();

    if (!isFreeTrialAvailable || !isRequested) {
        return null;
    }

    return (
        <FreeTrialCardFlow
            app={app}
            open
            onActivate={activateFreeTrial}
            onClose={clearRequest}
            onCreateAddress={() => {
                clearRequest();
                onCreateAddress();
            }}
            onGoToInbox={() => {
                clearRequest();
                onGoToInbox();
            }}
        />
    );
};
