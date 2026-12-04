import { c } from 'ttag';

import { EnrichedError, sendErrorReport, shouldTrackError } from '@proton/drive/legacy/errorHandling';
import { getNodeName } from '@proton/drive/modules/nodes';
import type { NodeEntity } from '@proton/drive/sdk';
import { getFileExtension } from '@proton/shared/lib/helpers/mimetype';

import { getNodeStorageSize } from '../../../utils/sdk/getNodeStorageSize';
import { isTransferCancelError } from '../../../utils/transfer';
import { DownloadStatus, useDownloadManagerStore } from '../downloadManager.store';
import { downloadLogDebug } from './downloadLogger';

function trackError(error: unknown, downloadId: string, nodes: NodeEntity[]) {
    const errorMessage = c('Info').t`Unexpected download error`;
    const { updateDownloadItem } = useDownloadManagerStore.getState();
    const errorToHandle = error instanceof Error ? error : new Error(errorMessage);
    // The browser's quota message is too long for the transfer row; error reports keep the original
    const errorToShow =
        errorToHandle.name === 'QuotaExceededError'
            ? new Error(c('Error').t`Not enough browser storage`, { cause: errorToHandle })
            : errorToHandle;
    updateDownloadItem(downloadId, { status: DownloadStatus.Failed, error: errorToShow });

    if (!shouldTrackError(errorToHandle)) {
        return;
    }

    sendErrorReport(
        new EnrichedError(errorToHandle.message, {
            tags: {
                component: 'download-manager',
            },
            extra: {
                filesTypes: nodes.map((f) => getFileExtension(getNodeName(f))),
                storageSize: nodes.reduce((acc, node) => getNodeStorageSize(node) + acc, 0),
            },
        })
    );
}

export function handleDownloadError(downloadId: string, nodes: NodeEntity[], error: unknown, aborted?: boolean) {
    const { updateDownloadItem, getQueueItem } = useDownloadManagerStore.getState();
    const isCancelled = Boolean(aborted) || isTransferCancelError(error);

    if (isCancelled) {
        const currentItem = getQueueItem(downloadId);
        // A failed download is stopped after its failure is reported --> it keeps its error.
        if (currentItem?.status === DownloadStatus.Failed) {
            return;
        }
        // If retry() was called before this async callback fired, the download will have
        // isRetried:true and a non-terminal status. Don't overwrite it with Cancelled.
        if (currentItem?.isRetried && currentItem.status !== DownloadStatus.Cancelled) {
            return;
        }
        updateDownloadItem(downloadId, { status: DownloadStatus.Cancelled, error: undefined });
    } else if (getQueueItem(downloadId)?.status !== DownloadStatus.Cancelled) {
        downloadLogDebug('Download error', { downloadId, error });
        trackError(error, downloadId, nodes);
    }
}
