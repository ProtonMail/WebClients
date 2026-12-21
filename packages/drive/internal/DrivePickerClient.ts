import type { FileUploadClient } from '../modules/upload';
import type { ProtonDriveClient } from '../sdk';

/** The client supplied by the app for one picker session. */
export type DrivePickerClient = FileUploadClient &
    Pick<
        ProtonDriveClient,
        | 'getMyFilesRootFolder'
        | 'iterateDevices'
        | 'iterateFolderChildrenNodeUids'
        | 'iterateNodes'
        | 'iterateSharedWithMeNodeUids'
        | 'iterateThumbnails'
    >;
