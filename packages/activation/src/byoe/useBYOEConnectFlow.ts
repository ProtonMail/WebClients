import { useState } from 'react';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';
import useLoading from '@proton/hooks/useLoading';

import { getBYOEDisabledNotification } from '../constants';
import type { BYOEAddressLimit } from '../helpers/byoeAddresses';
import useBYOEAddressesCounts from '../hooks/useBYOEAddressesCounts';
import { useBYOEFreeTrial } from './freeTrial/useBYOEFreeTrial';
import { useMailImportTrialEligibility } from './freeTrial/useMailImportTrialEligibility';
import { useBYOEGating } from './useBYOEGating';

/** What the user asked for by clicking the button, once the gating let them through. */
export type BYOEConnectRequest =
    | { type: 'connect'; offerFreeTrial?: boolean }
    | { type: 'conversion' }
    | { type: 'limit'; limit: BYOEAddressLimit };

interface Props {
    onBYOEFlowStart?: () => void;
    onClick?: () => void;
}

/**
 * The part of a "connect an address" button that runs on every page where it is shown: is it usable, and what does
 * a click lead to. The rest of the flow (modals, connection, failures) lives in `useBYOEConnectSession`, which is only
 * mounted once there is a request, so an unused button stays cheap.
 */
export const useBYOEConnectFlow = ({ onBYOEFlowStart, onClick }: Props) => {
    const { createNotification } = useNotifications();
    const [addresses] = useAddresses();

    const { hasAccessToBYOE, isLoadingGating, checkGating, isInMaintenance } = useBYOEGating();
    const { forwardingList } = useBYOEAddressesCounts();

    const { isFreeTrialAvailable } = useBYOEFreeTrial();
    const checkTrialEligibility = useMailImportTrialEligibility();
    const [isCheckingTrialEligibility, withCheckingTrialEligibility] = useLoading();

    const disabled = isLoadingGating || isInMaintenance || !addresses || isCheckingTrialEligibility;

    const [request, setRequest] = useState<BYOEConnectRequest | undefined>();

    const handleAddForwarding = async () => {
        if (disabled) {
            return;
        }

        onClick?.();
        const outcome = checkGating();
        if (outcome === 'feature-disabled') {
            createNotification(getBYOEDisabledNotification());
        } else if (outcome === 'free-limit' || outcome === 'paid-limit') {
            setRequest({ type: 'limit', limit: outcome });
        } else {
            if (forwardingList.length > 0 && hasAccessToBYOE) {
                onBYOEFlowStart?.();
                setRequest({ type: 'conversion' });
                return;
            }

            const offerFreeTrial = isFreeTrialAvailable
                ? await withCheckingTrialEligibility(checkTrialEligibility)
                : false;
            if (offerFreeTrial === undefined) {
                return;
            }
            onBYOEFlowStart?.();
            setRequest({ type: 'connect', offerFreeTrial });
        }
    };

    return {
        disabled,
        hasAccessToBYOE,
        request,
        handleAddForwarding,
        clearRequest: () => setRequest(undefined),
    };
};
