import { type ProtonDriveClient, SDKEvent } from '@protontech/drive-sdk';
import type { ProtonDrivePhotosClient } from '@protontech/drive-sdk/dist/protonDrivePhotosClient';
import type { ProtonDrivePublicLinkClient } from '@protontech/drive-sdk/dist/protonDrivePublicLinkClient';

import { useUploadQueueStore } from '../store/uploadQueue.store';
import { UploadStatus, isTerminalStatus } from '../types';

type TransferClient = Pick<ProtonDriveClient | ProtonDrivePhotosClient | ProtonDrivePublicLinkClient, 'onMessage'>;

/**
 * Tracks SDK upload transfer activity (paused/resumed state)
 *
 * TODO: This should be moved to a shared location (transfer manager) as it will be needed
 * for downloads as well. Consider making it generic to handle both upload and download transfers.
 */
export class SDKTransferActivity {
    // Unscoped transfers use the registry. Picker sessions can overlap in the same queue.
    private disposers = new Map<TransferClient | undefined, () => void>();
    private paused = new Set<TransferClient | undefined>();

    subscribe(drive: TransferClient, scope?: TransferClient): void {
        if (this.disposers.has(scope)) {
            return;
        }
        const unsubscribePaused = drive.onMessage(SDKEvent.TransfersPaused, () => this.handleTransfersPaused(scope));
        const unsubscribeResumed = drive.onMessage(SDKEvent.TransfersResumed, () => this.handleTransfersResumed(scope));
        this.disposers.set(scope, () => {
            unsubscribePaused();
            unsubscribeResumed();
        });
    }

    unsubscribe(): void {
        this.disposers.forEach((dispose) => dispose());
        this.disposers.clear();
        this.paused.clear();
    }

    isSubscribed(scope?: TransferClient): boolean {
        return this.disposers.has(scope);
    }

    isPaused(scope?: TransferClient): boolean {
        return this.paused.has(scope);
    }

    /**
     * Check if all uploads are done and unsubscribe from SDK events if so
     */
    checkAndUnsubscribeIfQueueEmpty(): void {
        const uploadQueueStore = useUploadQueueStore.getState();
        const hasActiveUploads = uploadQueueStore.getQueue().some((item) => !isTerminalStatus(item.status));

        if (!hasActiveUploads && this.disposers.size) {
            this.unsubscribe();
        }
    }

    /**
     * Handle SDK TransfersPaused event - mark all in-progress uploads as paused
     */
    private handleTransfersPaused(scope?: TransferClient): void {
        const uploadQueueStore = useUploadQueueStore.getState();
        this.paused.add(scope);

        const allItems = uploadQueueStore.getQueue();
        const inProgressIds = allItems
            .filter((item) => item.drive === scope && item.status === UploadStatus.InProgress)
            .map((item) => item.uploadId);
        if (inProgressIds.length > 0) {
            uploadQueueStore.updateQueueItems(inProgressIds, { status: UploadStatus.PausedServer });
        }
    }

    /**
     * Handle SDK TransfersResumed event - resume all paused uploads
     */
    private handleTransfersResumed(scope?: TransferClient): void {
        const uploadQueueStore = useUploadQueueStore.getState();
        this.paused.delete(scope);

        const allItems = uploadQueueStore.getQueue();
        const pausedIds = allItems
            .filter((item) => item.drive === scope && item.status === UploadStatus.PausedServer)
            .map((item) => item.uploadId);
        if (pausedIds.length > 0) {
            uploadQueueStore.updateQueueItems(pausedIds, { status: UploadStatus.InProgress });
        }
    }
}
