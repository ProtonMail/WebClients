import { AppStateManager } from '@proton/pass/components/Core/AppStateManager';
import { clientReady } from '@proton/pass/lib/client';
import type {
    ContextBridgeApi,
    ItemId,
    NativeAutofillCredentials,
    NativeAutofillLogin,
    ShareId,
} from '@proton/pass/types';
import type { LoginItem } from '@proton/pass/types/data/items';
import type { Maybe, MaybeNull } from '@proton/pass/types/utils';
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
    sync(): void;
}

export const createNativeAutofillService = ({
    bridge,
    datasource,
}: NativeAutofillServiceOptions): NativeAutofillService => {
    let enabled = false;

    const onCredentialsRequested = (shareId: ShareId, itemId: ItemId): NativeAutofillCredentials => {
        const item = datasource.getItem(shareId, itemId);
        if (!item) logger.error(`[NativeAutofill] item ${logId(itemId)} in ${logId(shareId)} not found`);
        return item ? intoNativeAutofillCredentials(item) : EMPTY_CREDENTIALS;
    };

    const onItemsRequested = (): NativeAutofillLogin[] => intoNativeAutofillLogins(datasource.getItems());

    const onItemIconRequested = async (shareId: ShareId, itemId: ItemId): Promise<MaybeNull<string>> => {
        const item = datasource.getItem(shareId, itemId);
        return item ? ((await datasource.getItemIcon(item)) ?? null) : null;
    };

    const service: NativeAutofillService = {
        init: asyncLock(async () => {
            if (!enabled && (await bridge.macos?.isMAS())) {
                enabled = true;
                AppStateManager.subscribe((state) => bridge.macos?.notifyHostUnlocked(clientReady(state.status)));
                bridge.macos?.onItemsRequested(onItemsRequested);
                bridge.macos?.onCredentialsRequested(onCredentialsRequested);
                bridge.macos?.onItemIconRequested(onItemIconRequested);
            }
        }),

        sync: () => {
            if (enabled) {
                const logins = datasource.getItems();
                void bridge.macos?.indexLogins(intoNativeAutofillLogins(logins));
            }
        },
    };

    return service;
};
