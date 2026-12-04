import { RateLimitedError, ValidationError } from '@protontech/drive-sdk';

import { sendErrorReport } from '@proton/drive/legacy/errorHandling';

import { DownloadStatus, useDownloadManagerStore } from '../downloadManager.store';
import { handleDownloadError } from './handleError';

vi.mock('@proton/drive/legacy/errorHandling', async () => ({
    ...(await vi.importActual('@proton/drive/legacy/errorHandling')),
    sendErrorReport: vi.fn(),
}));

describe('handleDownloadError', () => {
    const addItem = () =>
        useDownloadManagerStore.getState().addDownloadItem({
            name: 'archive.zip',
            storageSize: 100,
            status: DownloadStatus.InProgress,
            nodeUids: ['node-uid'],
            downloadedBytes: 0,
        });
    beforeEach(() => {
        vi.clearAllMocks();
    });

    const getError = (downloadId: string) => useDownloadManagerStore.getState().getQueueItem(downloadId)?.error;

    it('should show a short message for storage quota errors', () => {
        const downloadId = addItem();

        handleDownloadError(
            downloadId,
            [],
            new DOMException(
                'The operation failed because it would cause the application to exceed its storage quota.',
                'QuotaExceededError'
            )
        );

        expect(getError(downloadId)?.message).toBe('Not enough browser storage');
    });

    it('should keep the error of a failed download stopped afterwards', () => {
        const downloadId = addItem();
        handleDownloadError(downloadId, [], new DOMException('Quota exceeded', 'QuotaExceededError'));

        handleDownloadError(downloadId, [], new Error('Transfer stopped'), true);

        const item = useDownloadManagerStore.getState().getQueueItem(downloadId);
        expect(item?.status).toBe(DownloadStatus.Failed);
        expect(item?.error?.message).toBe('Not enough browser storage');
    });

    it('should report unexpected errors', () => {
        handleDownloadError(addItem(), [], new Error('Unexpected'));

        expect(sendErrorReport).toHaveBeenCalledTimes(1);
    });

    it.each([new ValidationError('No permission'), new RateLimitedError('Too many requests')])(
        'should mark the download as failed without reporting $name',
        (error) => {
            const downloadId = addItem();

            handleDownloadError(downloadId, [], error);

            expect(getError(downloadId)).toBe(error);
            expect(sendErrorReport).not.toHaveBeenCalled();
        }
    );
});
