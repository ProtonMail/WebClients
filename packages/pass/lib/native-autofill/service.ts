import { AppStateManager } from '@proton/pass/components/Core/AppStateManager';
import { clientReady } from '@proton/pass/lib/client';
import { intoNativeAutofillCredentials, intoNativeAutofillLogins } from '@proton/pass/lib/native-autofill/utils';
import { selectAllLoginItems, selectItem } from '@proton/pass/store/selectors';
import type { State } from '@proton/pass/store/types';
import type { ContextBridgeApi } from '@proton/pass/types';
import { logger } from '@proton/pass/utils/logger';

type NativeAutofillServiceOptions = {
    bridge: ContextBridgeApi;
};

export type NativeAutofillService = {
    init: (getState: () => State) => void;
    update: (getState: () => State) => void;
};

export const createNativeAutofillService = ({ bridge }: NativeAutofillServiceOptions): NativeAutofillService => {
    const service: NativeAutofillService = {
        init: async (getState) => {
            const isMas = await bridge.nativeMacOsIsMAS();
            if (!isMas) return;

            AppStateManager.subscribe((state) => bridge.nativeMacOsNotifyHostUnlocked(clientReady(state.status)));

            bridge.nativeMacOsOnItemsRequested((requestId) => {
                const logins = selectAllLoginItems(getState());
                void bridge.nativeMacOsDeliverItems(requestId, intoNativeAutofillLogins(logins));
            });

            bridge.nativeMacOsOnCredentialsRequested((requestId, shareId, itemId) => {
                const item = selectItem<'login'>(shareId, itemId)(getState());
                if (!item) {
                    logger.debug('[Native MacOS] credential request: item not found', { shareId, itemId });
                    void bridge.nativeMacOsDeliverCredentials(requestId, {
                        password: '',
                        totpUri: '',
                        passkeys: [],
                    });
                    return;
                }
                void bridge.nativeMacOsDeliverCredentials(requestId, intoNativeAutofillCredentials(item));
            });
        },

        update: async (getState) => {
            const logins = selectAllLoginItems(getState());
            void bridge.nativeMacOsIndexLogins(intoNativeAutofillLogins(logins));
        },
    };

    return service;
};
