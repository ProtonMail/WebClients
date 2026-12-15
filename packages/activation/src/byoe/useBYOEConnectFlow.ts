import { useState } from 'react';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useNotifications } from '@proton/app-context/useNotifications';

import { getBYOEDisabledNotification } from '../constants';
import type { BYOEAddressLimit } from '../helpers/byoeAddresses';
import useBYOEAddressesCounts from '../hooks/useBYOEAddressesCounts';
import { useBYOEGating } from './useBYOEGating';

/** What the user asked for by clicking the button, once the gating let them through. */
export type BYOEConnectRequest =
    | { type: 'connect' }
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
    const disabled = isLoadingGating || isInMaintenance || !addresses;

    const [request, setRequest] = useState<BYOEConnectRequest | undefined>();

    const handleAddForwarding = () => {
        onClick?.();

        if (!addresses) {
            return;
        }

        const outcome = checkGating();
        if (outcome === 'feature-disabled') {
            createNotification(getBYOEDisabledNotification());
        } else if (outcome === 'free-limit' || outcome === 'paid-limit') {
            setRequest({ type: 'limit', limit: outcome });
        } else {
            onBYOEFlowStart?.();
            setRequest(forwardingList.length > 0 && hasAccessToBYOE ? { type: 'conversion' } : { type: 'connect' });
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
