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
    EMPTY_CREDENTIALS,
    intoNativeAutofillCredentials,
    intoNativeAutofillLogins,
    intoSanitizedPasskey,
} from './utils';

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

const passkey = { keyId: 'key-1', rpId: 'proton.me' } as Passkey;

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
    let macos: jest.Mocked<MacOSBridge>;
    let bridge: jest.Mocked<ContextBridgeApi>;
    let datasource: {
        getItem: jest.Mock;
        getItems: jest.Mock;
        getItemIcon: jest.Mock;
        onItemAutofilled: jest.Mock;
        savePasskey: jest.Mock;
    };

    const initTestService = async (options: {
        isMas: boolean;
    }): Promise<{
        service: NativeAutofillService;
        onItemsRequested: Parameters<MacOSBridge['onItemsRequested']>[0];
        onCredsRequested: Parameters<MacOSBridge['onCredentialsRequested']>[0];
        onItemIconRequested: Parameters<MacOSBridge['onItemIconRequested']>[0];
        onItemAutofilled: Parameters<MacOSBridge['onItemAutofilled']>[0];
        onPasskeyCreated: Parameters<MacOSBridge['onPasskeyCreated']>[0];
    }> => {
        macos.isMAS.mockResolvedValue(options.isMas);
        const service = createNativeAutofillService({ bridge, config, datasource });
        await service.init();

        return {
            service,
            onItemsRequested: macos.onItemsRequested.mock.calls[0]?.[0],
            onCredsRequested: macos.onCredentialsRequested.mock.calls[0]?.[0],
            onItemIconRequested: macos.onItemIconRequested.mock.calls[0]?.[0],
            onItemAutofilled: macos.onItemAutofilled.mock.calls[0]?.[0],
            onPasskeyCreated: macos.onPasskeyCreated.mock.calls[0]?.[0],
        };
    };

    beforeEach(() => {
        AppStateManager.reset();

        macos = {
            isMAS: jest.fn(),
            notifyHostUnlocked: jest.fn(),
            onItemsRequested: jest.fn(),
            onCredentialsRequested: jest.fn(),
            onItemIconRequested: jest.fn(),
            onItemAutofilled: jest.fn(),
            onPasskeyCreated: jest.fn(),
            onHttpRequested: jest.fn(),
            indexLogins: jest.fn(),
            isAutofillEnabled: jest.fn().mockResolvedValue(false),
        } as unknown as jest.Mocked<MacOSBridge>;

        bridge = { macos } as unknown as jest.Mocked<ContextBridgeApi>;

        datasource = {
            getItem: jest.fn(),
            getItems: jest.fn(() => []),
            getItemIcon: jest.fn(),
            onItemAutofilled: jest.fn(),
            savePasskey: jest.fn(),
        };
    });

    afterEach(() => {
        jest.clearAllMocks();
        AppStateManager.reset();
    });

    describe('`NativeAutofillService::init`', () => {
        test('noops when not on MAS', async () => {
            await initTestService({ isMas: false });
            expect(macos.onItemsRequested).not.toHaveBeenCalled();
            expect(macos.onCredentialsRequested).not.toHaveBeenCalled();
            expect(macos.onItemIconRequested).not.toHaveBeenCalled();

            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostUnlocked).not.toHaveBeenCalled();
        });

        test('noops when `macos` bridge is unavailable', async () => {
            bridge = { macos: null } as unknown as jest.Mocked<ContextBridgeApi>;
            const service = createNativeAutofillService({ bridge, config, datasource });
            await service.init();

            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostUnlocked).not.toHaveBeenCalled();
        });

        test('registers bridge listeners on MAS', async () => {
            await initTestService({ isMas: true });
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

        test('noops when init ran but not on MAS', async () => {
            datasource.getItems.mockReturnValue([createLogin()]);
            const { service } = await initTestService({ isMas: false });
            service.sync();
            expect(datasource.getItems).not.toHaveBeenCalled();
            expect(macos.indexLogins).not.toHaveBeenCalled();
        });

        test('indexes transformed logins after init', async () => {
            const items = [createLogin({ name: 'A', totpUri: 'otpauth://totp/A' })];
            datasource.getItems.mockReturnValue(items);
            const { service } = await initTestService({ isMas: true });

            service.sync();

            const [payload] = macos.indexLogins.mock.calls[0];
            expect(macos.indexLogins).toHaveBeenCalledTimes(1);
            expect(payload).toEqual(intoNativeAutofillLogins(items));
        });
    });

    describe('`AppStatus` subscriber', () => {
        test('notifies host `true` on READY status', async () => {
            await initTestService({ isMas: true });
            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostUnlocked).toHaveBeenLastCalledWith(true);
        });

        test('notifies host `false` on non-READY status', async () => {
            await initTestService({ isMas: true });
            AppStateManager.setStatus(AppStatus.SESSION_LOCKED);
            expect(macos.notifyHostUnlocked).toHaveBeenLastCalledWith(false);

            AppStateManager.setStatus(AppStatus.BOOTING);
            expect(macos.notifyHostUnlocked).toHaveBeenLastCalledWith(false);
        });

        test('wipes indexed logins once when signed out', async () => {
            await initTestService({ isMas: true });
            AppStateManager.setStatus(AppStatus.UNAUTHORIZED);
            AppStateManager.setLocalID(1);
            expect(macos.indexLogins).toHaveBeenCalledTimes(1);
            expect(macos.indexLogins).toHaveBeenCalledWith([]);
        });

        test('keeps indexed logins when locked', async () => {
            await initTestService({ isMas: true });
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
            await initTestService({ isMas: true });

            macos.isAutofillEnabled.mockResolvedValue(true);
            await focus();
            expect(macos.indexLogins).toHaveBeenCalledTimes(1);
            expect(macos.indexLogins).toHaveBeenCalledWith(intoNativeAutofillLogins(items));

            await focus();
            expect(macos.indexLogins).toHaveBeenCalledTimes(1);
        });

        test('does not index when AutoFill stays disabled', async () => {
            await initTestService({ isMas: true });
            await focus();
            expect(macos.indexLogins).not.toHaveBeenCalled();
        });
    });

    describe('`onItemsRequested`', () => {
        test('returns transformed items', async () => {
            const itemA = createLogin({ name: 'A', totpUri: '' });
            const itemB = createLogin({ name: 'B', totpUri: 'otpauth://totp/B' });
            datasource.getItems.mockReturnValue([itemA, itemB]);
            const { onItemsRequested } = await initTestService({ isMas: true });
            expect(onItemsRequested({ passkeys: false })).toEqual(intoNativeAutofillLogins([itemA, itemB]));
        });

        test('returns empty list when no items', async () => {
            datasource.getItems.mockReturnValue([]);
            const { onItemsRequested } = await initTestService({ isMas: true });
            expect(onItemsRequested({ passkeys: false })).toEqual([]);
        });

        test('filters out inactive items', async () => {
            const active = createLogin({ name: 'active' });
            const trashed: LoginItem = { ...createLogin({ name: 'trashed' }), state: ItemState.Trashed };
            datasource.getItems.mockReturnValue([active, trashed]);
            const { onItemsRequested } = await initTestService({ isMas: true });
            expect(onItemsRequested({ passkeys: false })).toEqual(intoNativeAutofillLogins([active]));
        });

        test('returns only items with passkeys when filtering by passkeys', async () => {
            const withPasskey = createLogin({ name: 'with-passkey', passkeys: [passkey] });
            const withoutPasskey = createLogin({ name: 'without-passkey' });
            datasource.getItems.mockReturnValue([withPasskey, withoutPasskey]);
            const { onItemsRequested } = await initTestService({ isMas: true });
            expect(onItemsRequested({ passkeys: true })).toEqual(intoNativeAutofillLogins([withPasskey]));
        });

        test('returns empty list when filtering by passkeys and none have any', async () => {
            datasource.getItems.mockReturnValue([createLogin({ name: 'A' }), createLogin({ name: 'B' })]);
            const { onItemsRequested } = await initTestService({ isMas: true });
            expect(onItemsRequested({ passkeys: true })).toEqual([]);
        });
    });

    describe('`onCredentialsRequested`', () => {
        test('returns deobfuscated credentials when found', async () => {
            const item = createLogin({ password: 'pw', totpUri: 'otpauth://totp/X' });
            datasource.getItem.mockReturnValue(item);
            const { onCredsRequested } = await initTestService({ isMas: true });

            expect(onCredsRequested(item.shareId, item.itemId)).toEqual(intoNativeAutofillCredentials(item));
            expect(datasource.getItem).toHaveBeenCalledWith(item.shareId, item.itemId);
        });

        test('returns empty credentials when not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onCredsRequested } = await initTestService({ isMas: true });

            expect(onCredsRequested(uniqueId() as ShareId, uniqueId() as ItemId)).toEqual(EMPTY_CREDENTIALS);
        });
    });

    describe('`onItemIconRequested`', () => {
        test('returns the data URL when item and icon resolve', async () => {
            const item = createLogin();
            const dataURL = 'data:image/png;base64,iVBORw0KGgo';
            datasource.getItem.mockReturnValue(item);
            datasource.getItemIcon.mockResolvedValue(dataURL);
            const { onItemIconRequested } = await initTestService({ isMas: true });

            expect(await onItemIconRequested(item.shareId, item.itemId)).toBe(dataURL);
            expect(datasource.getItemIcon).toHaveBeenCalledWith(item);
        });

        test('returns null when item not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onItemIconRequested } = await initTestService({ isMas: true });

            expect(await onItemIconRequested(uniqueId() as ShareId, uniqueId() as ItemId)).toBeNull();
            expect(datasource.getItemIcon).not.toHaveBeenCalled();
        });

        test('returns null when icon resolves empty', async () => {
            const item = createLogin();
            datasource.getItem.mockReturnValue(item);
            datasource.getItemIcon.mockResolvedValue(undefined);
            const { onItemIconRequested } = await initTestService({ isMas: true });

            expect(await onItemIconRequested(item.shareId, item.itemId)).toBeNull();
        });
    });

    describe('`onItemAutofilled`', () => {
        test('forwards an edit intent appending the sanitized url to the datasource', async () => {
            const item = createLogin({ urls: [] });
            const update = intoUpdate(item, ['https://proton.me/']);

            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ isMas: true });
            onItemAutofilled(item.shareId, item.itemId, 'https://proton.me');

            expect(datasource.getItem).toHaveBeenCalledWith(item.shareId, item.itemId);
            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, update);
        });

        test('appends the sanitized url to the item`s existing urls', async () => {
            const item = createLogin({ urls: ['https://existing.com/'] });
            const update = intoUpdate(item, ['https://existing.com/', 'https://proton.me/']);

            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ isMas: true });
            onItemAutofilled(item.shareId, item.itemId, 'https://proton.me');

            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, update);
        });

        test('forwards no edit intent when no url is supplied', async () => {
            const item = createLogin();
            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ isMas: true });
            onItemAutofilled(item.shareId, item.itemId);

            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, undefined);
        });

        test('forwards no edit intent when the url is invalid', async () => {
            const item = createLogin();
            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ isMas: true });
            onItemAutofilled(item.shareId, item.itemId, 'not a url');

            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, undefined);
        });

        test('forwards no edit intent when the url is already present', async () => {
            const { url } = sanitizeURL('https://proton.me');
            const item = createLogin({ urls: [url] });
            datasource.getItem.mockReturnValue(item);
            const { onItemAutofilled } = await initTestService({ isMas: true });
            onItemAutofilled(item.shareId, item.itemId, 'https://proton.me');

            expect(datasource.onItemAutofilled).toHaveBeenCalledWith(item, undefined);
        });

        test('noops when item not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onItemAutofilled } = await initTestService({ isMas: true });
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
            const { onPasskeyCreated } = await initTestService({ isMas: true });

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
            const { onPasskeyCreated } = await initTestService({ isMas: true });

            await onPasskeyCreated(item.shareId, item.itemId, nativePasskey);
            expect(datasource.savePasskey).toHaveBeenCalledWith(update);
        });

        test('forwards the datasource result', async () => {
            const item = createLogin({ passkeys: [] });
            datasource.getItem.mockReturnValue(item);
            datasource.savePasskey.mockResolvedValue(false);
            const { onPasskeyCreated } = await initTestService({ isMas: true });

            await expect(onPasskeyCreated(item.shareId, item.itemId, nativePasskey)).resolves.toBe(false);
        });

        test('returns false and skips save when item not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onPasskeyCreated } = await initTestService({ isMas: true });

            await expect(onPasskeyCreated(uniqueId() as ShareId, uniqueId() as ItemId, nativePasskey)).resolves.toBe(
                false
            );
            expect(datasource.savePasskey).not.toHaveBeenCalled();
        });
    });
});
