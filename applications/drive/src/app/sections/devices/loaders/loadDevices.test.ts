import { AbortError, getDrive } from '@proton/drive/sdk';

import { useDevicesStore } from '../useDevices.store';
import { loadDevices } from './loadDevices';

vi.mock('@proton/drive/sdk', async () => ({
    ...(await vi.importActual('@proton/drive/sdk')),
    getDrive: vi.fn(),
}));

const blockedIterable = (blocked: Promise<void>) =>
    (async function* () {
        await blocked;
        yield* [];
    })();

const device = (uid: string) => ({ uid, name: { ok: true, value: uid }, rootFolderUid: `${uid}-root` });

describe('loadDevices', () => {
    const iterateDevices = vi.fn();

    beforeEach(() => {
        vi.clearAllMocks();
        vi.mocked(getDrive).mockReturnValue({ iterateDevices } as any);
    });

    it('keeps loading until the last of overlapping loads finishes', async () => {
        const first = Promise.withResolvers<void>();
        const second = Promise.withResolvers<void>();
        iterateDevices
            .mockReturnValueOnce(blockedIterable(first.promise))
            .mockReturnValueOnce(blockedIterable(second.promise));

        // A refresh aborts the first load and starts a second one.
        const firstAbortController = new AbortController();
        const firstLoad = loadDevices(firstAbortController.signal);
        firstAbortController.abort();
        const secondLoad = loadDevices(new AbortController().signal);

        first.resolve();
        await firstLoad;
        expect(useDevicesStore.getState().isLoading).toBe(true);

        second.resolve();
        await secondLoad;
        expect(useDevicesStore.getState().isLoading).toBe(false);
    });

    it('returns the devices listed', async () => {
        iterateDevices.mockReturnValueOnce(
            (async function* () {
                yield device('device-1');
            })()
        );

        const listedUids = await loadDevices(new AbortController().signal);

        expect(listedUids).toEqual(new Set(['device-1']));
        expect(useDevicesStore.getState().sortedItemUids).toEqual(['device-1']);
    });

    it('stops with an AbortError when aborted while the SDK yields cached devices', async () => {
        const abortController = new AbortController();
        iterateDevices.mockReturnValueOnce(
            (async function* () {
                abortController.abort();
                yield device('device-1');
            })()
        );

        await expect(loadDevices(abortController.signal)).rejects.toBeInstanceOf(AbortError);
        expect(useDevicesStore.getState().items.has('device-1')).toBe(false);
        expect(useDevicesStore.getState().isLoading).toBe(false);
    });
});
