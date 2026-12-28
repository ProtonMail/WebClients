import { BusDriverEventName, getBusDriver } from '@proton/drive/modules/busDriver';
import { uploadManager } from '@proton/drive/modules/upload';
import { ValidationError } from '@proton/drive/sdk';

import { subscribeToUploadEvents } from './subscribeToUploadEvents';
import { TransferManagerBannerType, useTransferManagerStore } from './transferManager.store';

vi.mock('@proton/drive/modules/busDriver', async () => ({
    ...(await vi.importActual('@proton/drive/modules/busDriver')),
    getBusDriver: vi.fn(),
}));
vi.mock('@proton/drive/modules/upload', () => ({
    uploadManager: { subscribeToEvents: vi.fn(), unsubscribeFromEvents: vi.fn() },
}));

describe('subscribeToUploadEvents', () => {
    it('should still emit created nodes when the uploaded node cannot be loaded', async () => {
        const emit = vi.fn();
        vi.mocked(getBusDriver).mockReturnValue({ emit } as any);
        subscribeToUploadEvents();
        const callback = vi.mocked(uploadManager.subscribeToEvents).mock.calls[0][1];
        const driveClient = { getNode: vi.fn().mockRejectedValue(new Error('Item not found')) };

        await callback(
            {
                type: 'file:complete',
                uploadId: 'upload1',
                nodeUid: 'node1',
                parentUid: 'parent1',
                isUpdatedNode: false,
                isForPhotos: true,
            },
            driveClient as any
        );

        expect(useTransferManagerStore.getState().getItem('upload1')).toBeUndefined();
        expect(emit).toHaveBeenCalledWith(
            { type: BusDriverEventName.CREATED_NODES, items: [{ uid: 'node1', parentUid: 'parent1' }] },
            driveClient
        );
    });

    // Decision table: error class x code. Only the backend's insufficient space (200002) is a full storage.
    it.each([
        {
            label: 'insufficient space',
            error: new ValidationError('Storage quota exceeded', 200002),
            banner: TransferManagerBannerType.StorageFull,
        },
        { label: 'another validation error', error: new ValidationError('Name taken', 2500), banner: undefined },
        {
            label: 'not a validation error',
            error: Object.assign(new Error('Storage quota exceeded'), { code: 200002 }),
            banner: undefined,
        },
    ])('should set the banner to $banner for $label', async ({ error, banner }) => {
        useTransferManagerStore.getState().setBannerType(undefined);
        subscribeToUploadEvents();
        const [[, callback]] = vi.mocked(uploadManager.subscribeToEvents).mock.calls.slice(-1);

        await callback({ type: 'file:error', uploadId: 'upload1', error, isForPhotos: false }, {} as any);

        expect(useTransferManagerStore.getState().bannerType).toBe(banner);
    });
});
