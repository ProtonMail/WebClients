import type { Session } from 'electron';

import { UpdateErrorType, UpdateStatus } from '@proton/pass/types/desktop';

import logger from '../../utils/logger';
import { type UpdateFile, downloadUpdate } from './download';
import { getUpdateStore, setUpdateStore } from './store';

export const mockDownload = async (session: Session, file: UpdateFile): Promise<void> => {
    logger.log(`[Update] Mock download from real source url=${file.url}`);
    setUpdateStore({ status: UpdateStatus.Downloading, progress: 0, newVersion: file.version });

    try {
        if (getUpdateStore().mockDoDownloadError) throw new Error('Mock download error (mockDoDownloadError=true)');
        const path = await downloadUpdate(session, file, (progress) => setUpdateStore({ progress }));
        logger.log(`[Update] Mock download verified, path=${path}`);
        setUpdateStore({ status: UpdateStatus.UpdateReady, progress: null });
    } catch (err) {
        logger.log('[Update] Mock download failed', err);
        setUpdateStore({ status: UpdateStatus.Error, errorType: UpdateErrorType.DownloadFailed, progress: null });
    }
};
