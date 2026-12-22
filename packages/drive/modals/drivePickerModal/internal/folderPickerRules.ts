import { rtlSanitize } from '@proton/shared/lib/helpers/string';

import { getDeviceName, getNodeName } from '../../../modules/nodes';
import { type NodeEntity, NodeType, type ProtonDriveClient } from '../../../sdk';
import type { FilePickerPath } from './types';
import { FilePickerLocation, UploadBlockedReason } from './types';

/** The part of the Drive client folder mode reads from. */
type FolderPickerDrive = Pick<ProtonDriveClient, 'getNodeHierarchy' | 'iterateDevices'>;

const toCrumb = (node: NodeEntity) => ({ uid: node.uid, name: rtlSanitize(getNodeName(node)) });

export const getFolderPath = async (
    drive: FolderPickerDrive,
    folderUid: string,
    myFilesRootUid: string,
    signal: AbortSignal
): Promise<FilePickerPath> => {
    const hierarchy = await drive.getNodeHierarchy(folderUid);
    const folder = hierarchy.at(-1);
    if (!folder || folder.type !== NodeType.Folder || folder.trashTime) {
        throw new Error('Invalid initial folder');
    }
    const top = hierarchy[0];
    let location = FilePickerLocation.SharedWithMe;
    let crumbs = hierarchy.map(toCrumb);
    if (top.uid === myFilesRootUid) {
        location = FilePickerLocation.MyFiles;
        crumbs = hierarchy.slice(1).map(toCrumb);
    } else {
        for await (const device of drive.iterateDevices(signal)) {
            if (device.rootFolderUid === top.uid) {
                location = FilePickerLocation.Devices;
                crumbs = [
                    { uid: top.uid, name: rtlSanitize(getDeviceName(device)) },
                    ...hierarchy.slice(1).map(toCrumb),
                ];
            }
        }
    }

    return { location, crumbs };
};

/** Why the open folder can't be picked. */
export enum FolderBlockedReason {
    /** A location root ("Shared with me", "Computers"): a list, not a folder. */
    NotAFolder = 'not-a-folder',
    /** The role of the folder is still being read. */
    Checking = 'checking',
    Unavailable = 'unavailable',
    ViewOnly = 'view-only',
}

export const getFolderBlockedReason = (
    uploadBlockedReason: UploadBlockedReason | undefined,
    allowDeviceRoot = false
): FolderBlockedReason | undefined => {
    switch (uploadBlockedReason) {
        case UploadBlockedReason.Unavailable:
            return FolderBlockedReason.Unavailable;
        case UploadBlockedReason.DeviceRoot:
            return allowDeviceRoot ? undefined : FolderBlockedReason.NotAFolder;
        case UploadBlockedReason.NotAFolder:
            return FolderBlockedReason.NotAFolder;
        case UploadBlockedReason.Checking:
            return FolderBlockedReason.Checking;
        case UploadBlockedReason.ReadOnly:
            return FolderBlockedReason.ViewOnly;
    }
    return undefined;
};
