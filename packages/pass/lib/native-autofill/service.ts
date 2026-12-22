import { AppStateManager } from '../../components/Core/AppStateManager';
import type { PassConfig } from '../../hooks/usePassConfig';
import type { ItemId, ShareId } from '../../types/crypto/pass-types';
import type { LoginItem, UniqueItem } from '../../types/data/items';
import type { ItemEditIntent } from '../../types/data/items.dto';
import type { TelemetryEvent } from '../../types/data/telemetry';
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
import { clientReady } from '../client';
import { fileAttachmentBuilder } from '../file-attachments/helpers';
import { sanitizeURL } from '../urls/utils/sanitize';
import {
    type NativeAutofillPolicy,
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
        getPolicy: () => NativeAutofillPolicy;
        isLocked: () => boolean;
        onItemAutofilled: (item: UniqueItem, update?: ItemEditIntent<'login'>) => void;
        savePasskey: (update: ItemEditIntent<'login'>) => Promise<boolean>;
        onTelemetry: (event: TelemetryEvent) => void;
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

    const notifyHostState = (status: AppStatus) =>
        bridge.macos?.notifyHostState(
            clientReady(status) && !datasource.isLocked(),
            datasource.getPolicy().passkeyDisabled
        );

    const isLocked = (): boolean => {
        const locked = datasource.isLocked();
        if (locked) void bridge.macos?.notifyHostState(false, datasource.getPolicy().passkeyDisabled);
        return locked;
    };

    const onCredentialsRequested = (shareId: ShareId, itemId: ItemId): MaybeNull<NativeAutofillCredentials> => {
        if (isLocked()) return null;
        const item = datasource.getItem(shareId, itemId);
        if (!item) logger.error(`[NativeAutofill] item ${logId(itemId)} in ${logId(shareId)} not found`);
        return item ? intoNativeAutofillCredentials(item, datasource.getPolicy()) : null;
    };

    const onItemsRequested = (): NativeAutofillLogin[] =>
        isLocked() ? [] : intoNativeAutofillLogins(datasource.getItems(), datasource.getPolicy());

    const onItemIconRequested = async (shareId: ShareId, itemId: ItemId): Promise<MaybeNull<string>> => {
        if (isLocked()) return null;
        const item = datasource.getItem(shareId, itemId);
        return item ? ((await datasource.getItemIcon(item)) ?? null) : null;
    };

    const onItemAutofilled = (shareId: ShareId, itemId: ItemId, autofilledUrl?: MaybeNull<string>): void => {
        if (isLocked()) return;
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
        if (isLocked()) return false;
        if (datasource.getPolicy().passkeyDisabled) {
            logger.warn('[NativeAutofill] passkey creation blocked by organization policy');
            return false;
        }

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

    /** The extension builds the whole event (`user_tier` is added when pushed):
     * only accept its own events so it can't write other features' telemetry. */
    const onTelemetryEvent = (eventJson: string): void => {
        try {
            const event = JSON.parse(eventJson);
            if (typeof event?.Event === 'string' && event.Event.startsWith('native_autofill.')) {
                return datasource.onTelemetry(event as TelemetryEvent);
            }
        } catch {}
        logger.warn('[NativeAutofill] dropped invalid telemetry event');
    };

    const service: NativeAutofillService = {
        init: asyncLock(async () => {
            if (!enabled && (await bridge.macos?.isAutofillSupported())) {
                enabled = true;
                autofillEnabled = (await bridge.macos?.isAutofillEnabled().catch(() => false)) ?? false;

                AppStateManager.subscribe(({ status }) => {
                    void notifyHostState(status);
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
                bridge.macos?.onTelemetryEvent(onTelemetryEvent);
            }
        }),

        sync: () => {
            if (enabled) {
                if (lastStatus) void notifyHostState(lastStatus);
                const logins = datasource.getItems();
                void bridge.macos?.indexLogins(intoNativeAutofillLogins(logins, datasource.getPolicy()));
            }
        },
    };

    return service;
};
