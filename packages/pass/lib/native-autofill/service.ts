import { AppStateManager } from '@proton/pass/components/Core/AppStateManager';
import { clientReady } from '@proton/pass/lib/client';
import { fileAttachmentBuilder } from '@proton/pass/lib/file-attachments/helpers';
import { hasPasskeys } from '@proton/pass/lib/items/item.predicates';
import type {
    ContextBridgeApi,
    ItemEditIntent,
    ItemId,
    NativeAutofillCredentials,
    NativeAutofillLogin,
    ShareId,
} from '@proton/pass/types';
import type { LoginItem, UniqueItem } from '@proton/pass/types/data/items';
import type { Maybe, MaybeNull } from '@proton/pass/types/utils';
import { asyncLock } from '@proton/pass/utils/fp/promises';
import { logId, logger } from '@proton/pass/utils/logger';
import { sanitizeURL } from '@proton/pass/utils/url/sanitize';

import { EMPTY_CREDENTIALS, intoNativeAutofillCredentials, intoNativeAutofillLogins } from './utils';

type NativeAutofillServiceOptions = {
    bridge: ContextBridgeApi;
    datasource: {
        getItem: (shareId: ShareId, itemId: ItemId) => Maybe<LoginItem>;
        getItems: () => LoginItem[];
        getItemIcon: (item: LoginItem) => Promise<Maybe<string>>;
        onItemAutofilled: (item: UniqueItem, update?: ItemEditIntent<'login'>) => void;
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

    const onItemsRequested = (filter: { passkeys: boolean }): NativeAutofillLogin[] => {
        const logins = datasource.getItems();
        return intoNativeAutofillLogins(filter.passkeys ? logins.filter(hasPasskeys) : logins);
    };

    const onItemIconRequested = async (shareId: ShareId, itemId: ItemId): Promise<MaybeNull<string>> => {
        const item = datasource.getItem(shareId, itemId);
        return item ? ((await datasource.getItemIcon(item)) ?? null) : null;
    };

    const onItemAutofilled = (shareId: ShareId, itemId: ItemId, autofilledUrl?: MaybeNull<string>): void => {
        const item = datasource.getItem(shareId, itemId);
        if (!item) return;

        /** Only compute an `ItemEditIntent` if `autofilledUrl` was supplied.
         * This mimicks autosave capabilities from the native extension. */
        const update = ((): Maybe<ItemEditIntent<'login'>> => {
            const sanitized = sanitizeURL(autofilledUrl ?? '');
            if (!sanitized.valid) return;

            const { data, revision: lastRevision } = item;
            const urls = Array.from(new Set(data.content.urls.concat(sanitized.url)));
            if (urls.length === data.content.urls.length) return;

            const update = { ...data, content: { ...data.content, urls } };
            const files = fileAttachmentBuilder();
            return { shareId, itemId, lastRevision, files, ...update };
        })();

        datasource.onItemAutofilled(item, update);
    };

    const service: NativeAutofillService = {
        init: asyncLock(async () => {
            if (!enabled && (await bridge.macos?.isMAS())) {
                enabled = true;
                AppStateManager.subscribe((state) => bridge.macos?.notifyHostUnlocked(clientReady(state.status)));
                bridge.macos?.onItemsRequested(onItemsRequested);
                bridge.macos?.onCredentialsRequested(onCredentialsRequested);
                bridge.macos?.onItemIconRequested(onItemIconRequested);
                bridge.macos?.onItemAutofilled(onItemAutofilled);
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
