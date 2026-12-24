import type { NodeEntity, ProtonDriveClient } from '../../../sdk';
import { MemberRole } from '../../../sdk';
import { getNodeEffectiveRoleFromHierarchy } from '../../nodes';
import type { TreeStoreItem } from './types';

export const DEVICES_ROOT_ID = 'devices-root';
export const SHARED_WITH_ME_ROOT_ID = 'shared-with-me-root';

export function makeTreeItemId(parentUid: string | null, uid: string) {
    return `${parentUid}___${uid}`;
}

export function getNodeUidFromTreeItemId(treeItemId: string) {
    return treeItemId.split('___').at(-1);
}

export async function findEffectiveRole(drive: ProtonDriveClient, node: NodeEntity) {
    if (node.directRole === MemberRole.Admin) {
        return MemberRole.Admin;
    }

    const ancestors = node.parentUid ? await drive.getNodeHierarchy(node.parentUid) : [];
    return getNodeEffectiveRoleFromHierarchy([...ancestors, node]);
}

/**
 * Devices do not expose their event scope, their root node does. Without it
 * the device is still listed, it is only not reloaded after missed events.
 */
export async function getDeviceTreeEventScopeId(
    drive: Pick<ProtonDriveClient, 'getNode'>,
    rootFolderUid: string
): Promise<string | undefined> {
    try {
        return (await drive.getNode(rootFolderUid)).treeEventScopeId;
    } catch {
        return undefined;
    }
}

/**
 * Lists the folders of the scope to reload after missed events, grouped by
 * depth from the top of the scope: each expanded folder, and its collapsed
 * ancestors in the scope so that a parent is always reloaded before its
 * children. Folders the tree doesn't show anymore, because an ancestor was
 * removed without them, are skipped.
 */
export function getFoldersToReloadByDepth(
    items: Map<string, TreeStoreItem>,
    expandedTreeIds: Map<string, boolean>,
    treeEventScopeId: string
): string[][] {
    const depths = new Map<string, number>();
    for (const item of items.values()) {
        if (!expandedTreeIds.get(item.treeItemId) || item.treeEventScopeId !== treeEventScopeId) {
            continue;
        }
        const branch: TreeStoreItem[] = [];
        let current: TreeStoreItem | undefined = item;
        let isShown = true;
        while (current?.treeEventScopeId === treeEventScopeId) {
            branch.unshift(current);
            if (!current.parentUid) {
                break;
            }
            const parent = items.get(current.parentUid);
            if (!parent) {
                // Directly shared nodes are also shown under "Shared with me".
                isShown = current.isSharedWithMe;
                break;
            }
            current = parent;
        }
        if (isShown) {
            branch.forEach((node, depth) => depths.set(node.nodeUid, depth));
        }
    }

    const levels: string[][] = [];
    for (const [nodeUid, depth] of depths) {
        (levels[depth] ??= []).push(nodeUid);
    }
    return levels.filter(Boolean);
}
