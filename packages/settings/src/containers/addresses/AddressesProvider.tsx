import type { ReactNode } from 'react';

import EasySwitchStoreInitializer from '@proton/activation/src/logic/EasySwitchStoreInitializer';
import EasySwitchStoreProvider from '@proton/activation/src/logic/StoreProvider';

/** The address actions read the BYOE sync state from the Easy Switch store. */
const AddressesProvider = ({ children }: { children: ReactNode }) => (
    <EasySwitchStoreProvider>
        <EasySwitchStoreInitializer>{children}</EasySwitchStoreInitializer>
    </EasySwitchStoreProvider>
);

export default AddressesProvider;
