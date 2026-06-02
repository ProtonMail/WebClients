import { AppStateManager } from '@proton/pass/components/Core/AppStateManager';
import { itemBuilder } from '@proton/pass/lib/items/item.builder';
import { createTestItem } from '@proton/pass/lib/items/item.test.utils';
import {
    EMPTY_CREDENTIALS,
    intoNativeAutofillCredentials,
    intoNativeAutofillLogins,
} from '@proton/pass/lib/native-autofill/utils';
import type { ContextBridgeApi, ItemId, LoginItem, MacOSBridge, ShareId } from '@proton/pass/types';
import { AppStatus, ItemState } from '@proton/pass/types';
import { uniqueId } from '@proton/pass/utils/string/unique-id';

import { type NativeAutofillService, createNativeAutofillService } from './service';

const createLogin = (overrides: { password?: string; totpUri?: string; name?: string } = {}): LoginItem => {
    const builder = itemBuilder('login');
    builder.get('metadata').set('name', overrides.name ?? 'My Login');
    builder.get('content').set('password', overrides.password ?? 'secret');
    builder.get('content').set('totpUri', overrides.totpUri ?? '');
    return createTestItem('login', { data: builder.data });
};

describe('createNativeAutofillService', () => {
    let macos: jest.Mocked<MacOSBridge>;
    let bridge: jest.Mocked<ContextBridgeApi>;
    let datasource: { getItem: jest.Mock; getItems: jest.Mock; getItemIcon: jest.Mock };

    const initTestService = async (options: {
        isMas: boolean;
    }): Promise<{
        service: NativeAutofillService;
        onItemsRequested: Parameters<MacOSBridge['onItemsRequested']>[0];
        onCredsRequested: Parameters<MacOSBridge['onCredentialsRequested']>[0];
        onItemIconRequested: Parameters<MacOSBridge['onItemIconRequested']>[0];
    }> => {
        macos.isMAS.mockResolvedValue(options.isMas);
        const service = createNativeAutofillService({ bridge, datasource });
        await service.init();

        return {
            service,
            onItemsRequested: macos.onItemsRequested.mock.calls[0]?.[0],
            onCredsRequested: macos.onCredentialsRequested.mock.calls[0]?.[0],
            onItemIconRequested: macos.onItemIconRequested.mock.calls[0]?.[0],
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
            indexLogins: jest.fn(),
        } as unknown as jest.Mocked<MacOSBridge>;

        bridge = { macos } as unknown as jest.Mocked<ContextBridgeApi>;

        datasource = { getItem: jest.fn(), getItems: jest.fn(() => []), getItemIcon: jest.fn() };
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
            const service = createNativeAutofillService({ bridge, datasource });
            await service.init();

            AppStateManager.setStatus(AppStatus.READY);
            expect(macos.notifyHostUnlocked).not.toHaveBeenCalled();
        });

        test('registers bridge listeners on MAS', async () => {
            await initTestService({ isMas: true });
            expect(macos.onItemsRequested).toHaveBeenCalledTimes(1);
            expect(macos.onCredentialsRequested).toHaveBeenCalledTimes(1);
            expect(macos.onItemIconRequested).toHaveBeenCalledTimes(1);
        });
    });

    describe('`NativeAutofillService::sync`', () => {
        test('noops before init', () => {
            datasource.getItems.mockReturnValue([createLogin()]);
            createNativeAutofillService({ bridge, datasource }).sync();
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
    });

    describe('`onItemsRequested`', () => {
        test('returns transformed items', async () => {
            const itemA = createLogin({ name: 'A', totpUri: '' });
            const itemB = createLogin({ name: 'B', totpUri: 'otpauth://totp/B' });
            datasource.getItems.mockReturnValue([itemA, itemB]);
            const { onItemsRequested } = await initTestService({ isMas: true });

            expect(onItemsRequested()).toEqual(intoNativeAutofillLogins([itemA, itemB]));
        });

        test('returns empty list when no items', async () => {
            datasource.getItems.mockReturnValue([]);
            const { onItemsRequested } = await initTestService({ isMas: true });

            expect(onItemsRequested()).toEqual([]);
        });

        test('filters out inactive items', async () => {
            const active = createLogin({ name: 'active' });
            const trashed: LoginItem = { ...createLogin({ name: 'trashed' }), state: ItemState.Trashed };
            datasource.getItems.mockReturnValue([active, trashed]);
            const { onItemsRequested } = await initTestService({ isMas: true });

            expect(onItemsRequested()).toEqual(intoNativeAutofillLogins([active]));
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
});
