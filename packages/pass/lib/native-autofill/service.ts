import { AppStateManager } from '@proton/pass/components/Core/AppStateManager';
import { clientReady } from '@proton/pass/lib/client';
import type { ContextBridgeApi, ItemId, ShareId } from '@proton/pass/types';
import type { LoginItem } from '@proton/pass/types/data/items';
import type { Maybe } from '@proton/pass/types/utils';
import { asyncLock } from '@proton/pass/utils/fp/promises';
import { logId, logger } from '@proton/pass/utils/logger';

import { EMPTY_CREDENTIALS, intoNativeAutofillCredentials, intoNativeAutofillLogins } from './utils';

type NativeAutofillServiceOptions = {
    bridge: ContextBridgeApi;
    datasource: {
        getItem: (shareId: ShareId, itemId: ItemId) => Maybe<LoginItem>;
        getItems: () => LoginItem[];
        getItemIcon: (item: LoginItem) => Promise<Maybe<string>>;
    };
};

export interface NativeAutofillService {
    init(): Promise<void>;
    update(): void;
}

export const createNativeAutofillService = ({
    bridge,
    datasource,
}: NativeAutofillServiceOptions): NativeAutofillService => {
    let enabled = false;

    const onCredentialsRequested = (requestId: string, shareId: ShareId, itemId: ItemId) => {
        const item = datasource.getItem(shareId, itemId);
        if (!item) logger.error(`[NativeAutofill] item ${logId(itemId)} in ${logId(shareId)} not found`);
        const credentials = item ? intoNativeAutofillCredentials(item) : EMPTY_CREDENTIALS;
        void bridge.nativeMacOsDeliverCredentials(requestId, credentials);
    };

    const onItemsRequested = (requestId: string) => {
        const logins = datasource.getItems();
        void bridge.nativeMacOsDeliverItems(requestId, intoNativeAutofillLogins(logins));
    };

    const onItemIconRequested = async (requestId: string, shareId: ShareId, itemId: ItemId) => {
        const item = datasource.getItem(shareId, itemId);
        if (!item) return;
        const dataURL = await datasource.getItemIcon(item);
        if (dataURL) void bridge.nativeMacOsDeliverItemIcon(requestId, dataURL);
    };

    const service: NativeAutofillService = {
        init: asyncLock(async () => {
            if (!enabled && (await bridge.nativeMacOsIsMAS())) {
                enabled = true;
                AppStateManager.subscribe((state) => bridge.nativeMacOsNotifyHostUnlocked(clientReady(state.status)));
                bridge.nativeMacOsOnItemsRequested(onItemsRequested);
                bridge.nativeMacOsOnCredentialsRequested(onCredentialsRequested);
                bridge.nativeMacOsOnItemIconRequested(onItemIconRequested);
            }
        }),

        update: () => {
            if (enabled) {
                const logins = datasource.getItems();
                void bridge.nativeMacOsIndexLogins(intoNativeAutofillLogins(logins));
            }
        },
    };

    return service;
};
