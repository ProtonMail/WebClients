import { AppStateManager } from '@proton/pass/components/Core/AppStateManager';
import { itemBuilder } from '@proton/pass/lib/items/item.builder';
import { createTestItem } from '@proton/pass/lib/items/item.test.utils';
import {
    EMPTY_CREDENTIALS,
    intoNativeAutofillCredentials,
    intoNativeAutofillLogins,
} from '@proton/pass/lib/native-autofill/utils';
import type { ContextBridgeApi, ItemId, LoginItem, ShareId } from '@proton/pass/types';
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
    let bridge: jest.Mocked<ContextBridgeApi>;
    let datasource: { getItem: jest.Mock; getItems: jest.Mock; getItemIcon: jest.Mock };

    const initTestService = async (options: {
        isMas: boolean;
    }): Promise<{
        service: NativeAutofillService;
        onItemsRequested: (requestId: string) => void;
        onCredsRequested: (requestId: string, shareId: ShareId, itemId: ItemId) => void;
        onItemIconRequested: (requestId: string, shareId: ShareId, itemId: ItemId) => Promise<void>;
    }> => {
        bridge.nativeMacOsIsMAS.mockResolvedValue(options.isMas);
        const service = createNativeAutofillService({ bridge, datasource });
        await service.init();

        return {
            service,
            onItemsRequested: bridge.nativeMacOsOnItemsRequested.mock.calls[0]?.[0],
            onCredsRequested: bridge.nativeMacOsOnCredentialsRequested.mock.calls[0]?.[0],
            onItemIconRequested: bridge.nativeMacOsOnItemIconRequested.mock.calls[0]?.[0],
        };
    };

    beforeEach(() => {
        AppStateManager.reset();

        bridge = {
            nativeMacOsIsMAS: jest.fn(),
            nativeMacOsNotifyHostUnlocked: jest.fn(),
            nativeMacOsOnItemsRequested: jest.fn(),
            nativeMacOsOnCredentialsRequested: jest.fn(),
            nativeMacOsOnItemIconRequested: jest.fn(),
            nativeMacOsDeliverItems: jest.fn(),
            nativeMacOsDeliverCredentials: jest.fn(),
            nativeMacOsDeliverItemIcon: jest.fn(),
            nativeMacOsIndexLogins: jest.fn(),
        } as unknown as jest.Mocked<ContextBridgeApi>;

        datasource = { getItem: jest.fn(), getItems: jest.fn(() => []), getItemIcon: jest.fn() };
    });

    afterEach(() => {
        jest.clearAllMocks();
        AppStateManager.reset();
    });

    describe('`NativeAutofillService::init`', () => {
        test('noops when not on MAS', async () => {
            await initTestService({ isMas: false });
            expect(bridge.nativeMacOsOnItemsRequested).not.toHaveBeenCalled();
            expect(bridge.nativeMacOsOnCredentialsRequested).not.toHaveBeenCalled();

            AppStateManager.setStatus(AppStatus.READY);
            expect(bridge.nativeMacOsNotifyHostUnlocked).not.toHaveBeenCalled();
        });

        test('registers bridge listeners on MAS', async () => {
            await initTestService({ isMas: true });
            expect(bridge.nativeMacOsOnItemsRequested).toHaveBeenCalledTimes(1);
            expect(bridge.nativeMacOsOnCredentialsRequested).toHaveBeenCalledTimes(1);
            expect(bridge.nativeMacOsOnItemIconRequested).toHaveBeenCalledTimes(1);
        });
    });

    describe('`NativeAutofillService::update`', () => {
        test('noops before init', () => {
            datasource.getItems.mockReturnValue([createLogin()]);
            createNativeAutofillService({ bridge, datasource }).update();
            expect(datasource.getItems).not.toHaveBeenCalled();
            expect(bridge.nativeMacOsIndexLogins).not.toHaveBeenCalled();
        });

        test('noops when init ran but not on MAS', async () => {
            datasource.getItems.mockReturnValue([createLogin()]);
            const { service } = await initTestService({ isMas: false });
            service.update();
            expect(datasource.getItems).not.toHaveBeenCalled();
            expect(bridge.nativeMacOsIndexLogins).not.toHaveBeenCalled();
        });

        test('indexes transformed logins after init', async () => {
            const items = [createLogin({ name: 'A', totpUri: 'otpauth://totp/A' })];
            datasource.getItems.mockReturnValue(items);
            const { service } = await initTestService({ isMas: true });

            service.update();

            const [payload] = bridge.nativeMacOsIndexLogins.mock.calls[0];
            expect(bridge.nativeMacOsIndexLogins).toHaveBeenCalledTimes(1);
            expect(payload).toEqual(intoNativeAutofillLogins(items));
        });
    });

    describe('`AppStatus` subscriber', () => {
        test('notifies host `true` on READY status', async () => {
            await initTestService({ isMas: true });
            AppStateManager.setStatus(AppStatus.READY);
            expect(bridge.nativeMacOsNotifyHostUnlocked).toHaveBeenLastCalledWith(true);
        });

        test('notifies host `false` on non-READY status', async () => {
            await initTestService({ isMas: true });
            AppStateManager.setStatus(AppStatus.SESSION_LOCKED);
            expect(bridge.nativeMacOsNotifyHostUnlocked).toHaveBeenLastCalledWith(false);

            AppStateManager.setStatus(AppStatus.BOOTING);
            expect(bridge.nativeMacOsNotifyHostUnlocked).toHaveBeenLastCalledWith(false);
        });
    });

    describe('`onItemsRequested`', () => {
        test('delivers transformed items', async () => {
            const requestId = uniqueId();
            const itemA = createLogin({ name: 'A', totpUri: '' });
            const itemB = createLogin({ name: 'B', totpUri: 'otpauth://totp/B' });
            datasource.getItems.mockReturnValue([itemA, itemB]);
            const { onItemsRequested } = await initTestService({ isMas: true });

            onItemsRequested(requestId);

            const [id, payload] = bridge.nativeMacOsDeliverItems.mock.calls[0];
            expect(bridge.nativeMacOsDeliverItems).toHaveBeenCalledTimes(1);
            expect(id).toBe(requestId);
            expect(payload).toEqual(intoNativeAutofillLogins([itemA, itemB]));
        });

        test('delivers empty list when no items', async () => {
            const requestId = uniqueId();
            datasource.getItems.mockReturnValue([]);
            const { onItemsRequested } = await initTestService({ isMas: true });

            onItemsRequested(requestId);

            const [id, payload] = bridge.nativeMacOsDeliverItems.mock.calls[0];
            expect(bridge.nativeMacOsDeliverItems).toHaveBeenCalledTimes(1);
            expect(id).toBe(requestId);
            expect(payload).toEqual([]);
        });

        test('filters out inactive items', async () => {
            const requestId = uniqueId();
            const active = createLogin({ name: 'active' });
            const trashed: LoginItem = { ...createLogin({ name: 'trashed' }), state: ItemState.Trashed };
            datasource.getItems.mockReturnValue([active, trashed]);
            const { onItemsRequested } = await initTestService({ isMas: true });

            onItemsRequested(requestId);

            const [id, payload] = bridge.nativeMacOsDeliverItems.mock.calls[0];
            expect(bridge.nativeMacOsDeliverItems).toHaveBeenCalledTimes(1);
            expect(id).toBe(requestId);
            expect(payload).toEqual(intoNativeAutofillLogins([active]));
        });
    });

    describe('`onCredentialsRequested`', () => {
        test('delivers deobfuscated credentials when found', async () => {
            const requestId = uniqueId();
            const item = createLogin({ password: 'pw', totpUri: 'otpauth://totp/X' });
            datasource.getItem.mockReturnValue(item);
            const { onCredsRequested } = await initTestService({ isMas: true });

            onCredsRequested(requestId, item.shareId, item.itemId);

            const [id, payload] = bridge.nativeMacOsDeliverCredentials.mock.calls[0];
            expect(datasource.getItem).toHaveBeenCalledWith(item.shareId, item.itemId);
            expect(bridge.nativeMacOsDeliverCredentials).toHaveBeenCalledTimes(1);
            expect(id).toBe(requestId);
            expect(payload).toEqual(intoNativeAutofillCredentials(item));
        });

        test('delivers empty credentials when not found', async () => {
            const requestId = uniqueId();
            const shareId = uniqueId() as ShareId;
            const itemId = uniqueId() as ItemId;
            datasource.getItem.mockReturnValue(undefined);
            const { onCredsRequested } = await initTestService({ isMas: true });

            onCredsRequested(requestId, shareId, itemId);

            const [id, payload] = bridge.nativeMacOsDeliverCredentials.mock.calls[0];
            expect(bridge.nativeMacOsDeliverCredentials).toHaveBeenCalledTimes(1);
            expect(id).toBe(requestId);
            expect(payload).toEqual(EMPTY_CREDENTIALS);
        });
    });

    describe('`onItemIconRequested`', () => {
        test('delivers data URL when item and icon resolve', async () => {
            const requestId = uniqueId();
            const item = createLogin();
            const dataURL = 'data:image/png;base64,iVBORw0KGgo';
            datasource.getItem.mockReturnValue(item);
            datasource.getItemIcon.mockResolvedValue(dataURL);
            const { onItemIconRequested } = await initTestService({ isMas: true });

            await onItemIconRequested(requestId, item.shareId, item.itemId);

            const [id, payload] = bridge.nativeMacOsDeliverItemIcon.mock.calls[0];
            expect(datasource.getItemIcon).toHaveBeenCalledWith(item);
            expect(bridge.nativeMacOsDeliverItemIcon).toHaveBeenCalledTimes(1);
            expect(id).toBe(requestId);
            expect(payload).toBe(dataURL);
        });

        test('noops when item not found', async () => {
            datasource.getItem.mockReturnValue(undefined);
            const { onItemIconRequested } = await initTestService({ isMas: true });

            await onItemIconRequested(uniqueId(), uniqueId() as ShareId, uniqueId() as ItemId);

            expect(datasource.getItemIcon).not.toHaveBeenCalled();
            expect(bridge.nativeMacOsDeliverItemIcon).not.toHaveBeenCalled();
        });

        test('noops when icon resolves empty', async () => {
            const item = createLogin();
            datasource.getItem.mockReturnValue(item);
            datasource.getItemIcon.mockResolvedValue(undefined);
            const { onItemIconRequested } = await initTestService({ isMas: true });

            await onItemIconRequested(uniqueId(), item.shareId, item.itemId);

            expect(bridge.nativeMacOsDeliverItemIcon).not.toHaveBeenCalled();
        });
    });
});
