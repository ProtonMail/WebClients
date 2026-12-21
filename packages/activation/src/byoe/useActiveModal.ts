import { useMemo, useState } from 'react';

import type { ModalStateProps } from '@proton/components/components/modalTwo/useModalState';

import type { BYOEAddressLimit } from '../helpers/byoeAddresses';
import type { TIME_PERIOD } from '../interface';
import type { BYOEConnectRequest } from './useBYOEConnectFlow';

interface ClaimableAddress {
    email: string;
    importEmails: boolean;
    importPeriod: TIME_PERIOD | undefined;
}

/** The modal the connect flow is showing, with the data only that modal needs. */
export type ActiveModal =
    | { type: 'sync'; expectedEmailAddress?: string }
    | { type: 'limit'; limit: BYOEAddressLimit }
    | { type: 'conversion' }
    | { type: 'upsell' }
    | { type: 'removeForwarding' }
    | { type: 'linkedToAnotherAccount' }
    | { type: 'claim'; address: ClaimableAddress };

/** The first modal a click leads to. */
export const getInitialModal = (request: BYOEConnectRequest): ActiveModal => {
    switch (request.type) {
        case 'limit':
            return { type: 'limit', limit: request.limit };
        case 'conversion':
            return { type: 'conversion' };
        default:
            return { type: 'sync' };
    }
};

/**
 * The one modal of the connect flow that is on screen. Showing another one replaces it: the conversion modal, for
 * example, hands over to the sync modal. The returned props are those of the active modal only (a modal that was
 * replaced cannot close its successor).
 */
export const useActiveModal = () => {
    const [state, setState] = useState<{ modal: ActiveModal; open: boolean } | undefined>();

    const showModal = (modal: ActiveModal) => setState({ modal, open: true });

    /**
     * Closes the active modal if it is of this type. The modal leaves the state once its closing animation is over,
     * so this is for the callbacks of a modal that is on screen.
     */
    const closeModal = (type: ActiveModal['type']) =>
        setState((prev) => (prev?.modal.type === type ? { ...prev, open: false } : prev));

    /** Removes the modal at once if it is of this type, for a flow that renders its own modal instead of it. */
    const dismissModal = (type: ActiveModal['type']) =>
        setState((prev) => (prev?.modal.type === type ? undefined : prev));

    const modal = state?.modal;
    const open = state?.open;
    // Memoized like `useModalState` does: modals use these callbacks in effects
    const modalProps = useMemo<ModalStateProps | undefined>(() => {
        if (!modal) {
            return undefined;
        }
        return {
            open: !!open,
            onClose: () => setState((prev) => (prev?.modal === modal ? { ...prev, open: false } : prev)),
            // Once the closing animation is over the modal is unmounted
            onExit: () => setState((prev) => (prev?.modal === modal && !prev.open ? undefined : prev)),
        };
    }, [modal, open]);

    return { activeModal: modal, modalProps, showModal, closeModal, dismissModal };
};
