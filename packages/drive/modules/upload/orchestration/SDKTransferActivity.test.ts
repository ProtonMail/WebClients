import type { Mock } from 'vitest';

import { SDKEvent, getDrive } from '../../../sdk';
import { useUploadQueueStore } from '../store/uploadQueue.store';
import { UploadStatus } from '../types';
import { SDKTransferActivity } from './SDKTransferActivity';

vi.mock('../../../sdk');
vi.mock('../store/uploadQueue.store');

describe('SDKTransferActivity', () => {
    let manager: SDKTransferActivity;
    let mockDrive: any;
    let mockOnMessage: Mock;
    let mockUnsubscribePaused: Mock;
    let mockUnsubscribeResumed: Mock;
    let mockGetQueue: Mock;
    let mockUpdateQueueItems: Mock;

    beforeEach(() => {
        vi.clearAllMocks();

        mockOnMessage = vi.fn();
        mockUnsubscribePaused = vi.fn();
        mockUnsubscribeResumed = vi.fn();
        mockGetQueue = vi.fn().mockReturnValue([]);
        mockUpdateQueueItems = vi.fn();

        mockOnMessage.mockReturnValueOnce(mockUnsubscribePaused).mockReturnValueOnce(mockUnsubscribeResumed);

        mockDrive = {
            onMessage: mockOnMessage,
        };

        vi.mocked(getDrive).mockReturnValue(mockDrive);

        vi.mocked(useUploadQueueStore.getState).mockReturnValue({
            getQueue: mockGetQueue,
            updateQueueItems: mockUpdateQueueItems,
        } as any);

        manager = new SDKTransferActivity();
    });

    describe('subscribe', () => {
        it('should subscribe to TransfersPaused and TransfersResumed events', () => {
            manager.subscribe(mockDrive);

            expect(mockOnMessage).toHaveBeenCalledTimes(2);
            expect(mockOnMessage).toHaveBeenCalledWith(SDKEvent.TransfersPaused, expect.any(Function));
            expect(mockOnMessage).toHaveBeenCalledWith(SDKEvent.TransfersResumed, expect.any(Function));
        });

        it('should not subscribe twice', () => {
            manager.subscribe(mockDrive);
            manager.subscribe(mockDrive);

            expect(mockOnMessage).toHaveBeenCalledTimes(2);
        });

        it('should mark as subscribed after subscribing', () => {
            expect(manager.isSubscribed()).toBe(false);

            manager.subscribe(mockDrive);

            expect(manager.isSubscribed()).toBe(true);
        });
    });

    describe('unsubscribe', () => {
        it('should unsubscribe from events', () => {
            manager.subscribe(mockDrive);
            manager.unsubscribe();

            expect(mockUnsubscribePaused).toHaveBeenCalled();
            expect(mockUnsubscribeResumed).toHaveBeenCalled();
        });

        it('should mark as not subscribed after unsubscribing', () => {
            manager.subscribe(mockDrive);
            expect(manager.isSubscribed()).toBe(true);

            manager.unsubscribe();

            expect(manager.isSubscribed()).toBe(false);
        });

        it('should handle unsubscribe when not subscribed', () => {
            manager.unsubscribe();

            expect(mockUnsubscribePaused).not.toHaveBeenCalled();
            expect(mockUnsubscribeResumed).not.toHaveBeenCalled();
        });
    });

    describe('isSubscribed', () => {
        it('should return false initially', () => {
            expect(manager.isSubscribed()).toBe(false);
        });

        it('should return true after subscribing', () => {
            manager.subscribe(mockDrive);

            expect(manager.isSubscribed()).toBe(true);
        });

        it('should return false after unsubscribing', () => {
            manager.subscribe(mockDrive);
            manager.unsubscribe();

            expect(manager.isSubscribed()).toBe(false);
        });
    });

    it('only pauses transfers owned by the client that emitted the event', () => {
        manager.subscribe(mockDrive, mockDrive);
        mockGetQueue.mockReturnValue([
            { uploadId: 'picker', drive: mockDrive, status: UploadStatus.InProgress },
            { uploadId: 'other', drive: {}, status: UploadStatus.InProgress },
            { uploadId: 'default', status: UploadStatus.InProgress },
        ]);
        mockOnMessage.mock.calls[0][1]();
        expect(manager.isPaused(mockDrive)).toBe(true);
        expect(manager.isPaused()).toBe(false);
        expect(mockUpdateQueueItems).toHaveBeenCalledWith(['picker'], { status: UploadStatus.PausedServer });
    });

    describe('isPaused', () => {
        it('should return false initially', () => {
            expect(manager.isPaused()).toBe(false);
        });

        it('should return true after TransfersPaused event', () => {
            manager.subscribe(mockDrive);

            const pausedHandler = mockOnMessage.mock.calls[0][1];
            pausedHandler();

            expect(manager.isPaused()).toBe(true);
        });

        it('should return false after TransfersResumed event', () => {
            manager.subscribe(mockDrive);

            const pausedHandler = mockOnMessage.mock.calls[0][1];
            const resumedHandler = mockOnMessage.mock.calls[1][1];

            pausedHandler();
            expect(manager.isPaused()).toBe(true);

            resumedHandler();
            expect(manager.isPaused()).toBe(false);
        });
    });

    describe('checkAndUnsubscribeIfQueueEmpty', () => {
        it('should unsubscribe when queue is empty', () => {
            mockGetQueue.mockReturnValue([]);
            manager.subscribe(mockDrive);

            manager.checkAndUnsubscribeIfQueueEmpty();

            expect(mockUnsubscribePaused).toHaveBeenCalled();
            expect(mockUnsubscribeResumed).toHaveBeenCalled();
        });

        it('should not unsubscribe when queue has pending items', () => {
            mockGetQueue.mockReturnValue([{ uploadId: 'file1', status: UploadStatus.Pending }]);
            manager.subscribe(mockDrive);

            manager.checkAndUnsubscribeIfQueueEmpty();

            expect(mockUnsubscribePaused).not.toHaveBeenCalled();
        });

        it('should not unsubscribe when queue has in-progress items', () => {
            mockGetQueue.mockReturnValue([{ uploadId: 'file1', status: UploadStatus.InProgress }]);
            manager.subscribe(mockDrive);

            manager.checkAndUnsubscribeIfQueueEmpty();

            expect(mockUnsubscribePaused).not.toHaveBeenCalled();
        });

        it('should unsubscribe when queue only has finished items', () => {
            mockGetQueue.mockReturnValue([
                { uploadId: 'file1', status: UploadStatus.Finished },
                { uploadId: 'file2', status: UploadStatus.Failed },
                { uploadId: 'file3', status: UploadStatus.Cancelled },
                { uploadId: 'file4', status: UploadStatus.Skipped },
            ]);
            manager.subscribe(mockDrive);

            manager.checkAndUnsubscribeIfQueueEmpty();

            expect(mockUnsubscribePaused).toHaveBeenCalled();
        });

        it('should unsubscribe when the sub-tree of a cancelled folder is all that is left', () => {
            mockGetQueue.mockReturnValue([
                { uploadId: 'folder1', status: UploadStatus.Cancelled },
                { uploadId: 'file1', status: UploadStatus.ParentCancelled },
                { uploadId: 'file2', status: UploadStatus.ParentCancelled },
            ]);
            manager.subscribe(mockDrive);

            manager.checkAndUnsubscribeIfQueueEmpty();

            expect(mockUnsubscribePaused).toHaveBeenCalled();
            expect(mockUnsubscribeResumed).toHaveBeenCalled();
        });

        it('should unsubscribe when queue only has photo and empty file outcomes', () => {
            mockGetQueue.mockReturnValue([
                { uploadId: 'photo1', status: UploadStatus.PhotosDuplicate },
                { uploadId: 'photo2', status: UploadStatus.NotSupportedForPhotos },
                { uploadId: 'file1', status: UploadStatus.EmptyFile },
            ]);
            manager.subscribe(mockDrive);

            manager.checkAndUnsubscribeIfQueueEmpty();

            expect(mockUnsubscribePaused).toHaveBeenCalled();
        });

        it('should not unsubscribe when an item still waits for a conflict decision', () => {
            mockGetQueue.mockReturnValue([
                { uploadId: 'file1', status: UploadStatus.Finished },
                { uploadId: 'file2', status: UploadStatus.ConflictFound },
            ]);
            manager.subscribe(mockDrive);

            manager.checkAndUnsubscribeIfQueueEmpty();

            expect(mockUnsubscribePaused).not.toHaveBeenCalled();
        });

        it('should do nothing when not subscribed', () => {
            mockGetQueue.mockReturnValue([]);

            manager.checkAndUnsubscribeIfQueueEmpty();

            expect(mockUnsubscribePaused).not.toHaveBeenCalled();
        });
    });

    describe('handleTransfersPaused', () => {
        it('should pause all in-progress uploads', () => {
            mockGetQueue.mockReturnValue([
                { uploadId: 'file1', status: UploadStatus.InProgress },
                { uploadId: 'file2', status: UploadStatus.InProgress },
                { uploadId: 'file3', status: UploadStatus.Pending },
            ]);

            manager.subscribe(mockDrive);
            const pausedHandler = mockOnMessage.mock.calls[0][1];
            pausedHandler();

            expect(mockUpdateQueueItems).toHaveBeenCalledTimes(1);
            expect(mockUpdateQueueItems).toHaveBeenCalledWith(['file1', 'file2'], {
                status: UploadStatus.PausedServer,
            });
        });

        it('should not affect non-in-progress uploads', () => {
            mockGetQueue.mockReturnValue([
                { uploadId: 'file1', status: UploadStatus.Pending },
                { uploadId: 'file2', status: UploadStatus.Finished },
                { uploadId: 'file3', status: UploadStatus.Failed },
            ]);

            manager.subscribe(mockDrive);
            const pausedHandler = mockOnMessage.mock.calls[0][1];
            pausedHandler();

            expect(mockUpdateQueueItems).not.toHaveBeenCalled();
        });

        it('should set isPaused flag', () => {
            manager.subscribe(mockDrive);
            const pausedHandler = mockOnMessage.mock.calls[0][1];

            expect(manager.isPaused()).toBe(false);
            pausedHandler();
            expect(manager.isPaused()).toBe(true);
        });
    });

    describe('handleTransfersResumed', () => {
        it('should resume all paused uploads', () => {
            mockGetQueue.mockReturnValue([
                { uploadId: 'file1', status: UploadStatus.PausedServer },
                { uploadId: 'file2', status: UploadStatus.PausedServer },
                { uploadId: 'file3', status: UploadStatus.Pending },
            ]);

            manager.subscribe(mockDrive);
            const resumedHandler = mockOnMessage.mock.calls[1][1];
            resumedHandler();

            expect(mockUpdateQueueItems).toHaveBeenCalledTimes(1);
            expect(mockUpdateQueueItems).toHaveBeenCalledWith(['file1', 'file2'], { status: UploadStatus.InProgress });
        });

        it('should not affect non-paused uploads', () => {
            mockGetQueue.mockReturnValue([
                { uploadId: 'file1', status: UploadStatus.Pending },
                { uploadId: 'file2', status: UploadStatus.InProgress },
                { uploadId: 'file3', status: UploadStatus.Finished },
            ]);

            manager.subscribe(mockDrive);
            const resumedHandler = mockOnMessage.mock.calls[1][1];
            resumedHandler();

            expect(mockUpdateQueueItems).not.toHaveBeenCalled();
        });

        it('should clear isPaused flag', () => {
            manager.subscribe(mockDrive);
            const pausedHandler = mockOnMessage.mock.calls[0][1];
            const resumedHandler = mockOnMessage.mock.calls[1][1];

            pausedHandler();
            expect(manager.isPaused()).toBe(true);

            resumedHandler();
            expect(manager.isPaused()).toBe(false);
        });
    });

    describe('pause and resume cycle', () => {
        it('should handle multiple pause/resume cycles', () => {
            mockGetQueue.mockReturnValue([{ uploadId: 'file1', status: UploadStatus.InProgress }]);

            manager.subscribe(mockDrive);
            const pausedHandler = mockOnMessage.mock.calls[0][1];
            const resumedHandler = mockOnMessage.mock.calls[1][1];

            pausedHandler();
            expect(manager.isPaused()).toBe(true);
            expect(mockUpdateQueueItems).toHaveBeenCalledWith(['file1'], { status: UploadStatus.PausedServer });

            mockUpdateQueueItems.mockClear();
            mockGetQueue.mockReturnValue([{ uploadId: 'file1', status: UploadStatus.PausedServer }]);

            resumedHandler();
            expect(manager.isPaused()).toBe(false);
            expect(mockUpdateQueueItems).toHaveBeenCalledWith(['file1'], { status: UploadStatus.InProgress });

            mockUpdateQueueItems.mockClear();
            mockGetQueue.mockReturnValue([{ uploadId: 'file1', status: UploadStatus.InProgress }]);

            pausedHandler();
            expect(manager.isPaused()).toBe(true);
            expect(mockUpdateQueueItems).toHaveBeenCalledWith(['file1'], { status: UploadStatus.PausedServer });
        });
    });
});
