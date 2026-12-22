import type { Mock, Mocked } from 'vitest';

import { AppStateManager } from '../../components/Core/AppStateManager';
import type { PassConfig } from '../../hooks/usePassConfig';
import type { ItemId, ShareId } from '../../types/crypto/pass-types';
import type { LoginItem } from '../../types/data/items';
import { ItemState } from '../../types/data/items';
import type { ItemEditIntent } from '../../types/data/items.dto';
import type { ContextBridgeApi, MacOSBridge } from '../../types/desktop';
import type { NativePasskeyCreation } from '../../types/desktop/native-autofill';
import { AutofillMode } from '../../types/protobuf';
import type { Unpack } from '../../types/utils';
import { AppStatus } from '../../types/worker/state';
import { uniqueId } from '../../utils/string/unique-id';
import { createTestItem } from '../../utils/tests/fixtures/items';
import { fileAttachmentBuilder } from '../file-attachments/helpers';
import { itemBuilder } from '../items/item.builder';
import { sanitizeURL } from '../urls/utils/sanitize';
import { type NativeAutofillService, createNativeAutofillService } from './service';
import {
    type NativeAutofillPolicy,
    intoNativeAutofillCredentials,
    intoNativeAutofillLogins,
    intoSanitizedPasskey,
} from './utils';

const ALLOW_ALL: NativeAutofillPolicy = { totpDisabled: false, passkeyDisabled: false };
const DENY_ALL: NativeAutofillPolicy = { totpDisabled: true, passkeyDisabled: true };

type Passkey = Unpack<LoginItem['data']['content']['passkeys']>;

const createLogin = (
    overrides: { password?: string; totpUri?: string; name?: string; urls?: string[]; passkeys?: Passkey[] } = {}
): LoginItem => {
    const builder = itemBuilder('login');
    builder.get('metadata').set('name', overrides.name ?? 'My Login');
    builder.get('content').set('password', overrides.password ?? 'secret');
    builder.get('content').set('totpUri', overrides.totpUri ?? '');
    builder.get('content').set(
        'autofillUrls',
        (overrides.urls ?? []).map((url) => ({ url, mode: AutofillMode.Default }))
    );
    builder.get('content').set('passkeys', overrides.passkeys ?? []);
    return createTestItem('login', { data: builder.data });
};

const config = { APP_NAME: 'proton-pass', APP_VERSION: '0.0.1-test' } as PassConfig;

const intoUpdate = (item: LoginItem, urls: string[]): ItemEditIntent<'login'> => ({
    shareId: item.shareId,
    itemId: item.itemId,
    lastRevision: item.revision,
    files: fileAttachmentBuilder(),
    ...item.data,
    content: { ...item.data.content, autofillUrls: urls.map((url) => ({ url, mode: AutofillMode.Default })) },
});

describe('createNativeAutofillService', () => {
    let macos: Mocked<MacOSBridge>;
    let bridge: Mocked<ContextBridgeApi>;
    let datasource: {
        getItem: Mock;
        getItems: Mock;
        getItemIcon: Mock;
        getPolicy: Mock;
        isLocked: Mock;
        onItemAutofilled: Mock;
        savePasskey: Mock;
        onTelemetry: Mock;
    };

    const initTestService = async (options: {
        supported: boolean;
    }): Promise<{
        service: NativeAutofillService;
        onItemsRequested: Parameters<MacOSBridge['onItemsRequested']>[0];
        onCredsRequested: Parameters<MacOSBridge['onCredentialsRequested']>[0];
        onItemIconRequested: Parameters<MacOSBridge['onItemIconRequested']>[0];
        onItemAutofilled: Parameters<MacOSBridge['onItemAutofilled']>[0];
        onPasskeyCreated: Parameters<MacOSBridge['onPasskeyCreated']>[0];
        onTelemetryEvent: Parameters<MacOSBridge['onTelemetryEvent']>[0];
    }> => {
        macos.isAutofillSupported.mockResolvedValue(options.supported);
        const service = createNativeAutofillService({ bridge, config, datasource });
        await service.init();

        return {
            service,
            onItemsRequested: macos.onItemsRequested.mock.calls[0]?.[0],
            onCredsRequested: macos.onCredentialsRequested.mock.calls[0]?.[0],
            onItemIconRequested: macos.onItemIconRequested.mock.calls[0]?.[0],
            onItemAutofilled: macos.onItemAutofilled.mock.calls[0]?.[0],
            onPasskeyCreated: macos.onPasskeyCreated.mock.calls[0]?.[0],
            onTelemetryEvent: macos.onTelemetryEvent.mock.calls[0]?.[0],
        };
    };

    beforeEach(() => {
        AppStateManager.reset();

        macos = {
            isAutofillSupported: vi.fn(),
            notifyHostState: vi.fn(),
            onItemsRequested: vi.fn(),
            onCredentialsRequested: vi.fn(),
            onItemIconRequested: vi.fn(),
            onItemAutofilled: vi.fn(),
            onPasskeyCreated: vi.fn(),
            onTelemetryEvent: vi.fn(),
            indexLogins: vi.fn(),
            isAutofillEnabled: vi.fn().mockResolvedValue(false),
        } as unknown as Mocked<MacOSBridge>;

        bridge = { macos } as unknown as Mocked<ContextBridgeApi>;

        datasource = {
            getItem: vi.fn(),
            getItems: vi.fn(() => []),
            getItemIcon: vi.fn(),
            getPolicy: vi.fn(() => ALLOW_ALL),
            isLocked: vi.fn(() => false),
            onItemAutofilled: vi.fn(),
            savePasskey: vi.fn(),
            onTelemetry: vi.fn(),
        };
    });

    afterEach(() => {
        vi.clearAllMocks();
        AppStateManager.reset();
    });

    describe('`NativeAutofillService::init`', () => {
        test('noops when native AutoFill is unsupported', async () => {
            await initTestService({ supported: false });
            expect(macos.onItemsRequested).not.toHaveBeenCalled();
            expect(macos.onCredentialsRequested).not.toHaveBeenCalled();
            expect(macos.onItemIconRequested).not.toHaveBeenCalled();

            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostState).not.toHaveBeenCalled();
        });

        test('noops when `macos` bridge is unavailable', async () => {
            bridge = { macos: null } as unknown as Mocked<ContextBridgeApi>;
            const service = createNativeAutofillService({ bridge, config, datasource });
            await service.init();

            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostState).not.toHaveBeenCalled();
        });

        test('registers bridge listeners when native AutoFill is supported', async () => {
            await initTestService({ supported: true });
            expect(macos.onItemsRequested).toHaveBeenCalledTimes(1);
            expect(macos.onCredentialsRequested).toHaveBeenCalledTimes(1);
            expect(macos.onItemIconRequested).toHaveBeenCalledTimes(1);
            expect(macos.onItemAutofilled).toHaveBeenCalledTimes(1);
            expect(macos.onPasskeyCreated).toHaveBeenCalledTimes(1);
        });
    });

    describe('`NativeAutofillService::sync`', () => {
        test('noops before init', () => {
            datasource.getItems.mockReturnValue([createLogin()]);
            createNativeAutofillService({ bridge, config, datasource }).sync();
            expect(datasource.getItems).not.toHaveBeenCalled();
            expect(macos.indexLogins).not.toHaveBeenCalled();
        });

        test('noops when init ran but native AutoFill is unsupported', async () => {
            datasource.getItems.mockReturnValue([createLogin()]);
            const { service } = await initTestService({ supported: false });
            service.sync();
            expect(datasource.getItems).not.toHaveBeenCalled();
            expect(macos.indexLogins).not.toHaveBeenCalled();
        });

        test('indexes transformed logins after init', async () => {
            const items = [createLogin({ name: 'A', totpUri: 'otpauth://totp/A' })];
            datasource.getItems.mockReturnValue(items);
            const { service } = await initTestService({ supported: true });

            service.sync();

            const [payload] = macos.indexLogins.mock.calls[0];
            expect(macos.indexLogins).toHaveBeenCalledTimes(1);
            expect(payload).toEqual(intoNativeAutofillLogins(items, ALLOW_ALL));
        });
    });

    describe('`AppStatus` subscriber', () => {
        test('notifies host `true` on READY status', async () => {
            await initTestService({ supported: true });
            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostState).toHaveBeenLastCalledWith(true, false);
        });

        test('notifies host `false` on non-READY status', async () => {
            await initTestService({ supported: true });
            AppStateManager.setStatus(AppStatus.SESSION_LOCKED);
            expect(macos.notifyHostState).toHaveBeenLastCalledWith(false, false);

            AppStateManager.setStatus(AppStatus.BOOTING);
            expect(macos.notifyHostState).toHaveBeenLastCalledWith(false, false);
        });

        test('forwards the organization passkey policy', async () => {
            datasource.getPolicy.mockReturnValue(DENY_ALL);
            await initTestService({ supported: true });
            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostState).toHaveBeenLastCalledWith(true, true);
        });

        test('re-sends the host state on sync to pick up policy changes', async () => {
            const { service } = await initTestService({ supported: true });
            AppStateManager.setStatus(AppStatus.READY);
            datasource.getPolicy.mockReturnValue(DENY_ALL);
            service.sync();
            expect(macos.notifyHostState).toHaveBeenLastCalledWith(true, true);
        });

        test('wipes indexed logins once when signed out', async () => {
            await initTestService({ supported: true });
            AppStateManager.setStatus(AppStatus.UNAUTHORIZED);
            AppStateManager.setLocalID(1);
            expect(macos.indexLogins).toHaveBeenCalledTimes(1);
            expect(macos.indexLogins).toHaveBeenCalledWith([]);
        });

        test('keeps indexed logins when locked', async () => {
            await initTestService({ supported: true });
            AppStateManager.setStatus(AppStatus.DESKTOP_LOCKED);
            AppStateManager.setStatus(AppStatus.SESSION_LOCKED);
            expect(macos.indexLogins).not.toHaveBeenCalled();
        });
    });

    describe('window focus', () => {
        const focus = async () => {
            window.dispatchEvent(new Event('focus'));
            await new Promise(process.nextTick);
        };

        test('indexes logins when AutoFill becomes enabled', async () => {
            const items = [createLogin()];
            datasource.getItems.mockReturnValue(items);
            await initTestService({ supported: true });

            macos.isAutofillEnabled.mockResolvedValue(true);
            await focus();
            expect(macos.indexLogins).toHaveBeenCalledTimes(1);
            expect(macos.indexLogins).toHaveBeenCalledWith(intoNativeAutofillLogins(items, ALLOW_ALL));

            await focus();
            expect(macos.indexLogins).toHaveBeenCalledTimes(1);
        });

        test('does not index when AutoFill stays disabled', async () => {
            await initTestService({ supported: true });
            await focus();
            expect(macos.indexLogins).not.toHaveBeenCalled();
        });
    });

    describe('lock TTL expired', () => {
        test('serves nothing while the lock TTL has expired', async () => {
            const item = createLogin({ urls: ['https://proton.me'] });
            datasource.getItem.mockReturnValue(item);
            datasource.getItems.mockReturnValue([item]);
            datasource.isLocked.mockReturnValue(true);
            const svc = await initTestService({ supported: true });

            expect(svc.onItemsRequested()).toEqual([]);
            expect(svc.onCredsRequested(item.shareId, item.itemId)).toBeNull();
            expect(await svc.onItemIconRequested(item.shareId, item.itemId)).toBeNull();
            svc.onItemAutofilled(item.shareId, item.itemId, 'https://other.me');
            expect(datasource.onItemAutofilled).not.toHaveBeenCalled();
            expect(await svc.onPasskeyCreated(item.shareId, item.itemId, {} as NativePasskeyCreation)).toBe(false);
            expect(datasource.savePasskey).not.toHaveBeenCalled();
        });

        test('reports the host as locked when refusing a request', async () => {
            const { onItemsRequested } = await initTestService({ supported: true });
            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostState).toHaveBeenLastCalledWith(true, false);

            datasource.isLocked.mockReturnValue(true);
            onItemsRequested();
            expect(macos.notifyHostState).toHaveBeenLastCalledWith(false, false);
        });

        test('keeps reporting the host as locked on status updates', async () => {
            datasource.isLocked.mockReturnValue(true);
            await initTestService({ supported: true });
            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostState).toHaveBeenLastCalledWith(false, false);
        });
    });

    describe('`onItemsRequested`', () => {
        test('returns transformed items', async () => {
            const itemA = createLogin({ name: 'A', totpUri: '' });
            const itemB = createLogin({ name: 'B', totpUri: 'otpauth://totp/B' });
            datasource.getItems.mockReturnValue([itemA, itemB]);
            const { onItemsRequested } = await initTestService({ supported: true });
            expect(onItemsRequested()).toEqual(intoNativeAutofillLogins([itemA, itemB], ALLOW_ALL));
        });

        test('returns empty list when no items', async () => {
            datasource.getItems.mockReturnValue([]);
            const { onItemsRequested } = await initTestService({ supported: true });
            expect(onItemsRequested()).toEqual([]);
        });

        test('filters out inactive items', async () => {
            const active = createLogin({ name: 'active' });
            const trashed: LoginItem = { ...createLogin({ name: 'trashed' }), state: ItemState.Trashed };
            datasource.getItems.mockReturnValue([active, trashed]);
            const { onItemsRequested } = await initTestService({ supported: true });
            expect(onItemsRequested()).toEqual(intoNativeAutofillLogins([active], ALLOW_ALL));
        });

        test('strips TOTP and passkeys when disabled by organization policy', async () => {
            const passkey = { keyId: 'key', rpId: 'proton.me' } as Passkey;
            datasource.getItems.mockReturnValue([createLogin({ totpUri: 'otpauth://totp/X', passkeys: [passkey] })]);
            datasource.getPolicy.mockReturnValue(DENY_ALL);
            const { onItemsRequested } = await initTestService({ supported: true });
            expect(onItemsRequested()).toEqual([expect.objectContaining({ hasTotp: false, passkeys: [] })]);
        });
    });

    describe('`onCredentialsRequested`', () => {
        test('returns deobfuscated credentials when found', async () => {
            const item = createLogin({ password: 'pw', totpUri: 'otpauth://totp/X' });
            datasource.getItem.mockReturnValue(item);
            const { onCredsRequested } = await initTestService({ supported: true });

            expect(onCredsRequested(item.shareId, item.itemId)).toEqual(intoNativeAutofillCredentials(item, ALLOW_ALL));
            expect(datasource.getItem).toHaveBeenCalledWith(item.shareId, item.itemId);
        });

        test('strips TOTP and passkeys when disabled by organization policy', async () => {
            const passkey = { keyId: 'key', rpId: 'proton.me', content: 'c2VjcmV0' } as Passkey;
            const item = createLogin({ password: 'pw', totpUri: 'otpauth://totp/X', passkeys: [passkey] });
            datasource.getItem.mockReturnValue(item);
            datasource.getPolicy.mockReturnValue(DENY_ALL);
            const { onCredsRequested } = await initTestService({ supported: true });

            expect(onCredsRequested(item.shareId, item.itemId)).toEqual({
                password: 'pw',
                totpUri: '',
                passkeys: [],
                hasAdvancedUrlRule: false,
            });
        });

        test('flags logins with a URL rule stricter than domain matching', async () => {
            const withMode = (mode: AutofillMode) => {
                const item = createLogin();
                item.data.content.autofillUrls = [{ url: 'https://proton.me', mode }];
                return item;
            };
            const { onCredsRequested } = await initTestService({ supported: true });

            for (const [mode, expected] of [
                [AutofillMode.Default, false],
                [AutofillMode.Never, false],
                [AutofillMode.Exact, true],
                [AutofillMode.RegularExpression, true],
            ] as const) {
                const item = withMode(mode);
                datasource.getItem.mockReturnValue(item);
                expect(onCredsRequested(item.shareId, item.itemId)?.hasAdvancedUrlRule).toBe(expected);
            }
        });

        test('returns `null` when not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onCredsRequested } = await initTestService({ supported: true });

            expect(onCredsRequested(uniqueId() as ShareId, uniqueId() as ItemId)).toBeNull();
        });
    });

    describe('`onItemIconRequested`', () => {
        test('returns the data URL when item and icon resolve', async () => {
            const item = createLogin();
            const dataURL = 'data:image/png;base64,iVBORw0KGgo';
            datasource.getItem.mockReturnValue(item);
            datasource.getItemIcon.mockResolvedValue(dataURL);
            const { onItemIconRequested } = await initTestService({ supported: true });

            expect(await onItemIconRequested(item.shareId, item.itemId)).toBe(dataURL);
            expect(datasource.getItemIcon).toHaveBeenCalledWith(item);
        });

        test('returns null when item not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onItemIconRequested } = await initTestService({ supported: true });

            expect(await onItemIconRequested(uniqueId() as ShareId, uniqueId() as ItemId)).toBeNull();
            expect(datasource.getItemIcon).not.toHaveBeenCalled();
        });

        test('returns null when icon resolves empty', async () => {
            const item = createLogin();
            datasource.getItem.mockReturnValue(item);
            datasource.getItemIcon.mockResolvedValue(undefined);
            const { onItemIconRequested } = await initTestService({ supported: true });

            expect(await onItemIconRequested(item.shareId, item.itemId)).toBeNull();
        });
    });

    describe('`onItemAutofilled`', () => {
        test('forwards an edit intent appending the sanitized url to the datasource', async () => {
            const item = createLogin({ urls: [] });
            const update = intoUpdate(item, ['https://proton.me/']);

            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ supported: true });
            onItemAutofilled(item.shareId, item.itemId, 'https://proton.me');

            expect(datasource.getItem).toHaveBeenCalledWith(item.shareId, item.itemId);
            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, update);
        });

        test('appends the sanitized url to the item`s existing urls', async () => {
            const item = createLogin({ urls: ['https://existing.com/'] });
            const update = intoUpdate(item, ['https://existing.com/', 'https://proton.me/']);

            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ supported: true });
            onItemAutofilled(item.shareId, item.itemId, 'https://proton.me');

            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, update);
        });

        test('forwards no edit intent when no url is supplied', async () => {
            const item = createLogin();
            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ supported: true });
            onItemAutofilled(item.shareId, item.itemId);

            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, undefined);
        });

        test('forwards no edit intent when the url is invalid', async () => {
            const item = createLogin();
            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ supported: true });
            onItemAutofilled(item.shareId, item.itemId, 'not a url');

            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, undefined);
        });

        test('forwards no edit intent when the url is already present', async () => {
            const { url } = sanitizeURL('https://proton.me');
            const item = createLogin({ urls: [url] });
            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ supported: true });
            onItemAutofilled(item.shareId, item.itemId, 'https://proton.me');

            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, undefined);
        });

        test('noops when item not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onItemAutofilled } = await initTestService({ supported: true });
            onItemAutofilled(uniqueId(), uniqueId(), 'https://proton.me');

            expect(datasource.onItemAutofilled).not.toHaveBeenCalled();
        });
    });

    describe('`onPasskeyCreated`', () => {
        const nativePasskey: NativePasskeyCreation = {
            keyId: 'key-1',
            content: 'Y29udGVudA==',
            domain: 'proton.me',
            rpId: 'proton.me',
            rpName: 'Proton',
            userName: 'user@proton.me',
            userDisplayName: 'User',
            userId: 'dXNlci1pZA==',
            credentialId: 'Y3JlZC1pZA==',
            userHandle: 'aGFuZGxl',
        };

        const intoPasskeyUpdate = (item: LoginItem, passkeys: Passkey[]): ItemEditIntent<'login'> => ({
            shareId: item.shareId,
            itemId: item.itemId,
            lastRevision: item.revision,
            files: fileAttachmentBuilder(),
            ...item.data,
            content: { ...item.data.content, passkeys },
        });

        test('appends the sanitized passkey to an item with none and forwards the edit intent', async () => {
            const item = createLogin({ passkeys: [] });
            const sanitized = intoSanitizedPasskey(nativePasskey, config);
            const update = intoPasskeyUpdate(item, [sanitized]);

            datasource.getItem.mockReturnValue(item);
            datasource.savePasskey.mockResolvedValue(true);
            const { onPasskeyCreated } = await initTestService({ supported: true });

            await expect(onPasskeyCreated(item.shareId, item.itemId, nativePasskey)).resolves.toBe(true);
            expect(datasource.getItem).toHaveBeenCalledWith(item.shareId, item.itemId);
            expect(datasource.savePasskey).toHaveBeenCalledWith(update);
        });

        test('appends to the item`s existing passkeys', async () => {
            const existing = { keyId: 'existing', rpId: 'proton.me' } as Passkey;
            const item = createLogin({ passkeys: [existing] });
            const update = intoPasskeyUpdate(item, [existing, intoSanitizedPasskey(nativePasskey, config)]);

            datasource.getItem.mockReturnValue(item);
            datasource.savePasskey.mockResolvedValue(true);
            const { onPasskeyCreated } = await initTestService({ supported: true });

            await onPasskeyCreated(item.shareId, item.itemId, nativePasskey);
            expect(datasource.savePasskey).toHaveBeenCalledWith(update);
        });

        test('forwards the datasource result', async () => {
            const item = createLogin({ passkeys: [] });
            datasource.getItem.mockReturnValue(item);
            datasource.savePasskey.mockResolvedValue(false);
            const { onPasskeyCreated } = await initTestService({ supported: true });

            await expect(onPasskeyCreated(item.shareId, item.itemId, nativePasskey)).resolves.toBe(false);
        });

        test('returns false and skips save when passkeys are disabled by organization policy', async () => {
            datasource.getItem.mockReturnValue(createLogin({ passkeys: [] }));
            datasource.getPolicy.mockReturnValue(DENY_ALL);
            const { onPasskeyCreated } = await initTestService({ supported: true });

            await expect(onPasskeyCreated(uniqueId() as ShareId, uniqueId() as ItemId, nativePasskey)).resolves.toBe(
                false
            );
            expect(datasource.savePasskey).not.toHaveBeenCalled();
        });

        test('returns false and skips save when item not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onPasskeyCreated } = await initTestService({ supported: true });

            await expect(onPasskeyCreated(uniqueId() as ShareId, uniqueId() as ItemId, nativePasskey)).resolves.toBe(
                false
            );
            expect(datasource.savePasskey).not.toHaveBeenCalled();
        });
    });

    describe('`onTelemetryEvent`', () => {
        test('forwards native AutoFill events unchanged', async () => {
            const event = {
                MeasurementGroup: 'pass.any.user_actions',
                Event: 'native_autofill.list_display',
                Values: {},
                Dimensions: { nativeAutofillListMode: 'password' },
            };
            const { onTelemetryEvent } = await initTestService({ supported: true });
            onTelemetryEvent(JSON.stringify(event));

            expect(datasource.onTelemetry).toHaveBeenCalledWith(event);
        });

        test.each([
            ['another feature', JSON.stringify({ Event: 'item.creation', Values: {}, Dimensions: {} })],
            ['a missing event name', JSON.stringify({ Values: {} })],
            ['invalid JSON', '{'],
            ['`null`', 'null'],
        ])('drops %s', async (_, eventJson) => {
            const { onTelemetryEvent } = await initTestService({ supported: true });
            onTelemetryEvent(eventJson);

            expect(datasource.onTelemetry).not.toHaveBeenCalled();
        });
    });
});
