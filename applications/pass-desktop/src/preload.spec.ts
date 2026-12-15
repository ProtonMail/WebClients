import { contextBridge, ipcRenderer } from 'electron';
import type { Mock } from 'vitest';

import type { ContextBridgeApi, MacOSBridge } from '@proton/pass/types/desktop';
import { awaiter } from '@proton/pass/utils/fp/promises';
import { uniqueId } from '@proton/pass/utils/string/unique-id';

import { XPC_RESPONSE } from './lib/native-macos';

vi.mock('electron', () => ({
    contextBridge: { exposeInMainWorld: vi.fn() },
    ipcRenderer: { on: vi.fn(), off: vi.fn(), invoke: vi.fn() },
}));

vi.mock('@proton/desktop/disableMouseNavigation', () => ({ disableMouseNavigation: vi.fn() }));
vi.mock('proton-pass-desktop-native', () => ({ native_macos: {} }));
vi.mock('./utils/logger', () => ({ __esModule: true, default: {} }));
vi.mock('./lib/account-back-button', () => ({ setupAccountBackButton: vi.fn() }));

const ipcOn = ipcRenderer.on as Mock;
const ipcInvoke = ipcRenderer.invoke as Mock;
const ipcEmit = (channel: string, arg: unknown) => {
    const [, listener] = ipcOn.mock.calls.find(([c]) => c === channel)!;
    return listener({}, arg);
};

let bridge: ContextBridgeApi;
let macos: MacOSBridge;

beforeAll(async () => {
    (globalThis as { BUILD_TARGET?: string }).BUILD_TARGET = 'darwin';
    await import('./preload');
    bridge = (contextBridge.exposeInMainWorld as Mock).mock.calls[0][1] as ContextBridgeApi;
    macos = bridge.macos!;
});

beforeEach(() => {
    ipcOn.mockClear();
    ipcInvoke.mockReset().mockResolvedValue({
        ok: true,
        result: undefined,
    });
});

describe('MacOS bridge', () => {
    test('`onItemsRequested` forwards the items', () => {
        macos.onItemsRequested(() => []);
        const requestId = uniqueId();
        const resChannel = XPC_RESPONSE['native-macos:requestItems'];

        ipcEmit('native-macos:requestItems', { requestId });
        expect(ipcInvoke).toHaveBeenCalledWith(resChannel, requestId, '[]');
    });

    test('`onCredentialsRequested` forwards the credentials', () => {
        const requestId = uniqueId();
        const resChannel = XPC_RESPONSE['native-macos:requestCredentials'];
        const resolve = vi.fn(() => ({ password: 'pw' }) as any);
        macos.onCredentialsRequested(resolve);

        ipcEmit('native-macos:requestCredentials', { requestId, shareId: 's2', itemId: 'i2' });
        expect(resolve).toHaveBeenCalledWith('s2', 'i2');
        expect(ipcInvoke).toHaveBeenCalledWith(resChannel, requestId, '{"password":"pw"}');
    });

    test('`onCredentialsRequested` forwards `null` when the item is not found', () => {
        const requestId = uniqueId();
        const resChannel = XPC_RESPONSE['native-macos:requestCredentials'];
        macos.onCredentialsRequested(() => null);

        ipcEmit('native-macos:requestCredentials', { requestId, shareId: 's2', itemId: 'i2' });
        expect(ipcInvoke).toHaveBeenCalledWith(resChannel, requestId, null);
    });

    test('`onItemIconRequested` forwards the `dataURL` image', async () => {
        const requestId = uniqueId();
        const resChannel = XPC_RESPONSE['native-macos:requestItemIcon'];
        macos.onItemIconRequested(async () => 'data:img');

        await ipcEmit('native-macos:requestItemIcon', { requestId, shareId: 's3', itemId: 'i3' });
        expect(ipcInvoke).toHaveBeenCalledWith(resChannel, requestId, 'data:img');
    });

    test('`onItemIconRequested` replies `null` when the resolver rejects', async () => {
        const requestId = uniqueId();
        const resChannel = XPC_RESPONSE['native-macos:requestItemIcon'];
        macos.onItemIconRequested(async () => Promise.reject(new Error('boom')));

        await ipcEmit('native-macos:requestItemIcon', { requestId, shareId: 's4', itemId: 'i4' });
        expect(ipcInvoke).toHaveBeenCalledWith(resChannel, requestId, null);
    });
});

describe('Auto-lock check', () => {
    test('replies once the renderer is done checking', async () => {
        const requestId = uniqueId();
        const check = awaiter<void>();
        bridge.onCheckAutoLock(() => check);

        const reply = ipcEmit('client:checkAutoLock', requestId);
        expect(ipcInvoke).not.toHaveBeenCalledWith('client:autoLockChecked', requestId);

        check.resolve();
        await reply;
        expect(ipcInvoke).toHaveBeenCalledWith('client:autoLockChecked', requestId);
    });

    test('replies even when the check fails', async () => {
        const requestId = uniqueId();
        bridge.onCheckAutoLock(() => Promise.reject(new Error('boom')));

        await ipcEmit('client:checkAutoLock', requestId);
        expect(ipcInvoke).toHaveBeenCalledWith('client:autoLockChecked', requestId);
    });
});
