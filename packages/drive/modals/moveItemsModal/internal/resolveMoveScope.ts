import { c } from 'ttag';

import { isMissingNode } from '../../../modules/nodes';
import type { ProtonDriveClient } from '../../../sdk';
import { FilePickerLocation, type FilePickerPath, type FolderScope, getFolderPath } from '../../drivePickerModal';

type Drive = Pick<ProtonDriveClient, 'iterateNodes' | 'getNodeHierarchy' | 'iterateDevices'>;

const rootOf = (path: FilePickerPath, myFilesUid: string) =>
    path.location === FilePickerLocation.MyFiles ? myFilesUid : path.crumbs[0]?.uid;

/** A move opens in the items' folder and stays in their location. */
export const resolveMoveScope = async (drive: Drive, nodeUids: string[], myFilesUid: string, signal: AbortSignal) => {
    const parents = new Set<string>();
    for await (const node of drive.iterateNodes(nodeUids, signal)) {
        if (isMissingNode(node) || !node.parentUid) {
            throw new Error('Missing move source folder');
        }
        parents.add(node.parentUid);
    }

    const [parent, ...others] = parents;
    if (!parent) {
        throw new Error('Cannot determine move source location');
    }
    const source = await getFolderPath(drive, parent, myFilesUid, signal);
    const sourceRoot = rootOf(source, myFilesUid);
    for (const uid of others) {
        signal.throwIfAborted();
        const [root] = await drive.getNodeHierarchy(uid);
        if (!root || root.uid !== sourceRoot) {
            throw new Error('Move sources span multiple locations');
        }
    }
    const moved = new Set(nodeUids);
    return {
        initial: others.length ? { location: source.location, crumbs: [] } : source,
        locations: [source.location],
        getDisabledReason: (path: FilePickerPath) => {
            if (path.crumbs.some(({ uid }) => moved.has(uid))) {
                return c('Info').t`Can't move a folder into itself`;
            }
            if (rootOf(path, myFilesUid) !== sourceRoot) {
                return c('Info').t`Can't move to another location`;
            }
            if (parents.has(path.crumbs.at(-1)?.uid ?? myFilesUid)) {
                return c('Info').t`Already in this folder`;
            }
        },
    } satisfies FolderScope;
};
