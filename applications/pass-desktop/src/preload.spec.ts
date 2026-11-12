import { contextBridge, ipcRenderer } from 'electron';

import type { ContextBridgeApi, MacOSBridge } from '@proton/pass/types/desktop';
import { uniqueId } from '@proton/pass/utils/string/unique-id';

import { XPC_RESPONSE } from './lib/native-macos';

jest.mock('electron', () => ({
    contextBridge: { exposeInMainWorld: jest.fn() },
    ipcRenderer: { on: jest.fn(), off: jest.fn(), invoke: jest.fn() },
}));

jest.mock('@proton/shared/lib/desktop/disableMouseNavigation', () => ({ disableMouseNavigation: jest.fn() }));
jest.mock('proton-pass-desktop-native', () => ({ native_macos: {} }));
jest.mock('proton-pass-desktop/utils/logger', () => ({ __esModule: true, default: {} }));
jest.mock('proton-pass-desktop/utils/platform', () => ({ isMAS: jest.fn() }));
jest.mock('./lib/account-back-button', () => ({ setupAccountBackButton: jest.fn() }));

const ipcOn = ipcRenderer.on as jest.Mock;
const ipcInvoke = ipcRenderer.invoke as jest.Mock;
const ipcEmit = (channel: string, arg: unknown) => {
    const [, listener] = ipcOn.mock.calls.find(([c]) => c === channel)!;
    return listener({}, arg);
};

let macos: MacOSBridge;

beforeAll(() => {
    (globalThis as { BUILD_TARGET?: string }).BUILD_TARGET = 'darwin';
    require('./preload');
    macos = ((contextBridge.exposeInMainWorld as jest.Mock).mock.calls[0][1] as ContextBridgeApi).macos!;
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
        const resolve = jest.fn(() => ({ password: 'pw' }) as any);
        macos.onCredentialsRequested(resolve);

        ipcEmit('native-macos:requestCredentials', { requestId, shareId: 's2', itemId: 'i2' });
        expect(resolve).toHaveBeenCalledWith('s2', 'i2');
        expect(ipcInvoke).toHaveBeenCalledWith(resChannel, requestId, '{"password":"pw"}');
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
