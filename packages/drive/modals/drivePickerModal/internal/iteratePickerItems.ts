import { rtlSanitize } from '@proton/shared/lib/helpers/string';

import { getDeviceName, getNodeName, iterateNodesFromUidsGenerator } from '../../../modules/nodes';
import type { NodeEntity, ProtonDriveClient } from '../../../sdk';
import { MemberRole, NodeType } from '../../../sdk';
import type { FilePickerItem, FilePickerPath } from './types';
import { FilePickerLocation } from './types';

/** The part of the Drive client the picker reads from. */
export type FilePickerDrive = Pick<
    ProtonDriveClient,
    | 'getMyFilesRootFolder'
    | 'iterateFolderChildrenNodeUids'
    | 'iterateSharedWithMeNodeUids'
    | 'iterateNodes'
    | 'iterateDevices'
>;

/**
 * The size of a file as the Drive app shows it: the size the uploader claimed, else the stored size of the active
 * revision. The total of all the revisions comes last: it counts a file's old versions too.
 */
const getFileSize = (node: NodeEntity) =>
    node.activeRevision?.claimedSize || node.activeRevision?.storageSize || node.totalStorageSize;

/** A Drive node as a picker item: files and folders only, never trashed ones. */
export const toPickerItem = (node: NodeEntity): FilePickerItem | undefined => {
    if (node.trashTime || (node.type !== NodeType.File && node.type !== NodeType.Folder)) {
        return undefined;
    }

    const isFile = node.type === NodeType.File;
    return {
        uid: node.uid,
        // Like the Drive explorer: right-to-left override characters can't disguise a file's real extension.
        name: rtlSanitize(getNodeName(node)),
        type: node.type,
        mediaType: node.mediaType,
        size: isFile ? getFileSize(node) : undefined,
        modificationTime: (isFile ? node.activeRevision?.claimedModificationTime : undefined) ?? node.modificationTime,
        revisionUid: isFile ? node.activeRevision?.uid : undefined,
        // Like the Drive explorer's SignatureIcon (`getSignatureIssues`): the key, the name or the content author
        // didn't verify.
        hasSignatureIssues:
            !node.keyAuthor.ok ||
            !node.nameAuthor.ok ||
            Boolean(node.activeRevision && !node.activeRevision.contentAuthor.ok),
        // Only a share root carries the user's membership: folders inside it take the role of the open folder.
        isViewOnly: node.membership?.role === MemberRole.Viewer,
    };
};

/** Loads the nodes of a UID listing in batches, so items stream while the listing still runs. */
const toPickerItems = async function* (
    drive: FilePickerDrive,
    nodeUids: AsyncIterable<string>,
    signal: AbortSignal,
    keep: (node: NodeEntity) => boolean = () => true
) {
    for await (const node of iterateNodesFromUidsGenerator<NodeEntity>(nodeUids, drive, { signal })) {
        if (!keep(node)) {
            continue;
        }
        const item = toPickerItem(node);
        if (item) {
            yield item;
        }
    }
};

/**
 * Lists the files and folders at a picker path, a location root or the last folder opened from it, one by one as the
 * SDK returns them, so the picker shows them without waiting for the whole folder, like the Drive explorer.
 */
export const iteratePickerItems = async function* (
    drive: FilePickerDrive,
    path: FilePickerPath,
    signal: AbortSignal
): AsyncGenerator<FilePickerItem> {
    const folderUid = path.crumbs.at(-1)?.uid;

    if (folderUid) {
        yield* toPickerItems(drive, drive.iterateFolderChildrenNodeUids(folderUid, undefined, signal), signal);
        return;
    }

    switch (path.location) {
        case FilePickerLocation.MyFiles: {
            const root = await drive.getMyFilesRootFolder();
            yield* toPickerItems(drive, drive.iterateFolderChildrenNodeUids(root.uid, undefined, signal), signal);
            return;
        }
        case FilePickerLocation.SharedWithMe:
            // Like the Drive app's Shared with me (`loadSharedWithMeNodes`): a node without a membership is only
            // reachable through a public link session, once its direct share was removed. Drive hides it.
            yield* toPickerItems(drive, drive.iterateSharedWithMeNodeUids(signal), signal, (node) => !!node.membership);
            return;
        case FilePickerLocation.Devices:
            for await (const device of drive.iterateDevices(signal)) {
                yield {
                    uid: device.rootFolderUid,
                    name: rtlSanitize(getDeviceName(device)),
                    type: NodeType.Folder,
                    modificationTime: device.lastSyncTime ?? device.creationTime,
                    hasSignatureIssues: false,
                };
            }
            return;
    }
};
