import type { ProtonDriveClient } from '@proton/drive/sdk';
import { NodeType, NodeWithSameNameExistsValidationError, getDrive } from '@proton/drive/sdk';
import { getItem, removeItem, setItem } from '@proton/shared/lib/helpers/storage';

import { isTransientDriveError } from './driveErrors';

const findChildFolderUid = async (
    drive: ProtonDriveClient,
    parentUid: string,
    name: string,
    signal?: AbortSignal
): Promise<string | undefined> => {
    const childUids: string[] = [];

    for await (const uid of drive.iterateFolderChildrenNodeUids(parentUid, { type: NodeType.Folder }, signal)) {
        childUids.push(uid);
    }

    if (!childUids.length) {
        return undefined;
    }

    for await (const node of drive.iterateNodes(childUids, signal)) {
        if (!('missingUid' in node) && node.name.ok && node.name.value === name && !node.trashTime) {
            return node.uid;
        }
    }

    return undefined;
};

/** Another upload or tab can create the same folder between the lookup and this call. */
const createChildFolder = async (
    drive: ProtonDriveClient,
    parentUid: string,
    name: string,
    signal?: AbortSignal
): Promise<string> => {
    try {
        return (await drive.createFolder(parentUid, name)).uid;
    } catch (error) {
        if (!(error instanceof NodeWithSameNameExistsValidationError)) {
            throw error;
        }

        const existing = await findChildFolderUid(drive, parentUid, name, signal);

        if (!existing) {
            throw error;
        }

        return existing;
    }
};

const walkFolderPath = async (
    drive: ProtonDriveClient,
    path: string[],
    create: boolean,
    signal?: AbortSignal
): Promise<string | undefined> => {
    const root = await drive.getMyFilesRootFolder();
    let currentUid = root.uid;

    for (const name of path) {
        const existing = await findChildFolderUid(drive, currentUid, name, signal);

        if (!existing && !create) {
            return undefined;
        }

        currentUid = existing ?? (await createChildFolder(drive, currentUid, name, signal));
    }

    return currentUid;
};

/** Only the folder at exactly this path under My files, never one remembered from before a rename or move. */
export const findDriveFolderUidAtPath = (path: string[], signal?: AbortSignal) =>
    walkFolderPath(getDrive(), path, false, signal);

interface ResolveParams {
    path: string[];
    storageKey: string;
    /** Only an upload passes true; a listing must not bring the folder into existence. */
    create: boolean;
    signal?: AbortSignal;
}

/**
 * The remembered UID is tried first because it survives rename and move, which the name walk does not.
 */
export async function resolveDriveFolderUid(params: ResolveParams & { create: true }): Promise<string>;
export async function resolveDriveFolderUid(params: ResolveParams): Promise<string | undefined>;
export async function resolveDriveFolderUid({
    path,
    storageKey,
    create,
    signal,
}: ResolveParams): Promise<string | undefined> {
    const drive = getDrive();
    const remembered = getItem(storageKey);

    if (remembered) {
        try {
            const node = await drive.getNode(remembered);

            if (node.type === NodeType.Folder && !node.trashTime) {
                return remembered;
            }
        } catch (error) {
            if (isTransientDriveError(error)) {
                throw error;
            }

            // Trashed, deleted, or on a volume we can no longer reach: fall back to the name walk.
        }

        removeItem(storageKey);
    }

    const folderUid = await walkFolderPath(drive, path, create, signal);

    if (folderUid) {
        setItem(storageKey, folderUid);
    }

    return folderUid;
}
