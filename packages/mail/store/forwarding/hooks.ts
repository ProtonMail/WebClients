import { baseUseSelector } from '@proton/react-redux-store/ProtonStoreContext';
import { createHooks } from '@proton/redux-utilities/hooks';
import type { OutgoingAddressForwarding } from '@proton/shared/lib/interfaces/AddressForwarding';

import { incomingAddressForwardingsThunk, selectIncomingForwarding } from './incoming';
import {
    outgoingAddressForwardingsThunk,
    selectActiveOutgoingE2EEForwardings,
    selectOutgoingForwarding,
} from './outgoing';

const incomingHooks = createHooks(incomingAddressForwardingsThunk, selectIncomingForwarding);
const outgoingHooks = createHooks(outgoingAddressForwardingsThunk, selectOutgoingForwarding);

export const useIncomingAddressForwardings = incomingHooks.useValue;
export const useGetIncomingAddressForwardings = incomingHooks.useGet;
export const useOutgoingAddressForwardings = outgoingHooks.useValue;
export const useGetOutgoingAddressForwardings = outgoingHooks.useGet;

export const useActiveOutgoingE2EEForwardings = (): [OutgoingAddressForwarding[], boolean] => {
    const [, loading] = useOutgoingAddressForwardings();
    return [baseUseSelector(selectActiveOutgoingE2EEForwardings), loading];
};
