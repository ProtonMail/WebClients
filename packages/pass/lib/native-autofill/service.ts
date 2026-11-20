import { AppStateManager } from '../../components/Core/AppStateManager';
import type { PassConfig } from '../../hooks/usePassConfig';
import type { ItemId, ShareId } from '../../types/crypto/pass-types';
import type { LoginItem, UniqueItem } from '../../types/data/items';
import type { ItemEditIntent } from '../../types/data/items.dto';
import type { ContextBridgeApi } from '../../types/desktop';
import type {
    NativeAutofillCredentials,
    NativeAutofillLogin,
    NativePasskeyCreation,
} from '../../types/desktop/native-autofill';
import { AutofillMode } from '../../types/protobuf';
import type { Maybe, MaybeNull } from '../../types/utils';
import { AppStatus } from '../../types/worker/state';
import { asyncLock } from '../../utils/fp/promises';
import { logId, logger } from '../../utils/logger';
import { api } from '../api/api';
import { clientReady } from '../client';
import { fileAttachmentBuilder } from '../file-attachments/helpers';
import { hasPasskeys } from '../items/item.predicates';
import { sanitizeURL } from '../urls/utils/sanitize';
import {
    EMPTY_CREDENTIALS,
    intoNativeAutofillCredentials,
    intoNativeAutofillLogins,
    intoSanitizedPasskey,
} from './utils';

type NativeAutofillServiceOptions = {
    bridge: ContextBridgeApi;
    config: PassConfig;
    datasource: {
        getItem: (shareId: ShareId, itemId: ItemId) => Maybe<LoginItem>;
        getItems: () => LoginItem[];
        getItemIcon: (item: LoginItem) => Promise<Maybe<string>>;
        onItemAutofilled: (item: UniqueItem, update?: ItemEditIntent<'login'>) => void;
        savePasskey: (update: ItemEditIntent<'login'>) => Promise<boolean>;
    };
};

export interface NativeAutofillService {
    init(): Promise<void>;
    sync(): void;
}

export const createNativeAutofillService = ({
    bridge,
    config,
    datasource,
}: NativeAutofillServiceOptions): NativeAutofillService => {
    let enabled = false;
    /** Last known state of the macOS AutoFill toggle (System Settings) */
    let autofillEnabled = false;
    let lastStatus: Maybe<AppStatus>;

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
            const { autofillUrls } = data.content;
            if (autofillUrls.some(({ url }) => url === sanitized.url)) return;

            const update = {
                ...data,
                content: {
                    ...data.content,
                    autofillUrls: [...autofillUrls, { url: sanitized.url, mode: AutofillMode.Default }],
                },
            };
            const files = fileAttachmentBuilder();
            return { shareId, itemId, lastRevision, files, ...update };
        })();

        datasource.onItemAutofilled(item, update);
    };

    /** Attaches a passkey created by the native AutoFill extension to the
     * existing login it targets, and resolves whether the save succeeded so the
     * native caller can complete (or fail) the registration. */
    const onPasskeyCreated = async (
        shareId: ShareId,
        itemId: ItemId,
        passkey: NativePasskeyCreation
    ): Promise<boolean> => {
        const item = datasource.getItem(shareId, itemId);
        if (!item) {
            logger.error(`[NativeAutofill] item ${logId(itemId)} in ${logId(shareId)} not found`);
            return false;
        }

        const { data, revision: lastRevision } = item;
        const passkeys = [...data.content.passkeys, intoSanitizedPasskey(passkey, config)];
        const update: ItemEditIntent<'login'> = {
            shareId,
            itemId,
            lastRevision,
            files: fileAttachmentBuilder(),
            ...data,
            content: { ...data.content, passkeys },
        };

        return datasource.savePasskey(update);
    };

    // Performs a payment-SDK HTTP request raised from Swift
    const onHttpRequested = async ({
        method,
        endpoint,
        body,
    }: {
        method: string;
        endpoint: string;
        body?: string;
    }): Promise<{ status: number; body: Record<string, any> }> => {
        /** SDK endpoints are absolute paths relative to `API_URL` (e.g. `/payments/v5/...`); the
         * api client already targets the `/api` base, so drop the leading slash. */
        if (!endpoint.startsWith('/')) throw new Error('Invalid SDK endpoint');
        const url = endpoint.slice(1);
        try {
            const res = (await api({
                url,
                method: method.toLowerCase() as 'get' | 'post',
                data: body ? JSON.parse(body) : undefined,
                output: 'raw',
            })) as Response;

            return { status: res.status, body: await res.json().catch(() => ({})) };
        } catch (err: any) {
            if (typeof err?.status === 'number') return { status: err.status, body: err.data ?? {} };
            throw err;
        }
    };

    const service: NativeAutofillService = {
        init: asyncLock(async () => {
            if (!enabled && (await bridge.macos?.isMAS())) {
                enabled = true;
                autofillEnabled = (await bridge.macos?.isAutofillEnabled().catch(() => false)) ?? false;

                AppStateManager.subscribe(({ status }) => {
                    bridge.macos?.notifyHostUnlocked(clientReady(status));
                    /** Every sign-out path ends up `UNAUTHORIZED`: wipe the indexed identities
                     * so they don't keep showing in macOS AutoFill. Locks keep the index. */
                    if (status === AppStatus.UNAUTHORIZED && lastStatus !== status) {
                        void bridge.macos?.indexLogins([]);
                    }
                    lastStatus = status;
                });

                /** AutoFill is toggled from System Settings or the system prompt, both of which
                 * hand focus back to the app: index right away when it becomes enabled, as
                 * indexation no-ops while it is disabled. */
                window.addEventListener('focus', async () => {
                    const next = (await bridge.macos?.isAutofillEnabled().catch(() => false)) ?? false;
                    if (next && !autofillEnabled) service.sync();
                    autofillEnabled = next;
                });

                bridge.macos?.onItemsRequested(onItemsRequested);
                bridge.macos?.onCredentialsRequested(onCredentialsRequested);
                bridge.macos?.onItemIconRequested(onItemIconRequested);
                bridge.macos?.onItemAutofilled(onItemAutofilled);
                bridge.macos?.onPasskeyCreated(onPasskeyCreated);
                bridge.macos?.onHttpRequested(onHttpRequested);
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
