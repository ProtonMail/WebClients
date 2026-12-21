import { UploadManager } from './UploadManager';

export const uploadManager = new UploadManager();

export { useUploadQueueStore } from './store/uploadQueue.store';

export type { FileUploadClient, UploadItem } from './types';
export { EmptyFileDecision, UploadConflictStrategy, UploadConflictType, UploadStatus, isTerminalStatus } from './types';
