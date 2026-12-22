import { handleSdkError } from '../../../legacy/errorHandling';
import { isMissingNode } from '../../../modules/nodes';
import type { ProtonDriveClient } from '../../../sdk';
import { type FolderScope, getFolderPath } from '../../drivePickerModal';

type Drive = Pick<ProtonDriveClient, 'iterateNodes' | 'getNodeHierarchy' | 'iterateDevices'>;

/** A copy opens in the items' folder, or at My files if it can't be resolved, and can go to any location. */
export const resolveCopyScope = async (
    drive: Drive,
    itemUids: string[],
    myFilesUid: string,
    signal: AbortSignal
): Promise<FolderScope> => {
    try {
        const parents = new Set<string>();
        for await (const node of drive.iterateNodes(itemUids, signal)) {
            if (!isMissingNode(node) && node.parentUid) {
                parents.add(node.parentUid);
            }
        }
        const [parent, ...others] = parents;
        const source = await getFolderPath(drive, parent ?? myFilesUid, myFilesUid, signal);
        return { initial: others.length ? { location: source.location, crumbs: [] } : source };
    } catch (error) {
        if (signal.aborted) {
            throw error;
        }
        handleSdkError(error, { showNotification: false });
        return {};
    }
};
