import type { NodeEntity } from '@protontech/drive-sdk';

import { ServerError, ValidationError } from '../../../sdk';
import type { FakeDriveClient, FakeDrivePhotosClient } from './fakeDriveClients';

const uidOf = (node: string | { uid: string }) => (typeof node === 'string' ? node : node.uid);
const nameOf = (node: NodeEntity) => (node.name.ok ? node.name.value : undefined);

/**
 * The trash of a fake volume, served as the backend (Slim-API `LinkTrashHandler`) and the SDK do.
 * Errors of a batch come from the SDK's `apiErrorFactory`: 2500 gives a `ValidationError`, other codes an
 * `APICodeError`, which the SDK does not export: its parent class is used, with the same message and code.
 * The Photos trash is empty.
 */
export const serveTrash = (drive: FakeDriveClient, photos: FakeDrivePhotosClient, nodes: Map<string, NodeEntity>) => {
    photos.iterateTrashedNodeUids = async function* () {
        yield* [];
    };

    // As the backend: every folder up to the root must be active.
    const hasTrashedAncestor = (node: NodeEntity) => {
        for (let parent = nodes.get(node.parentUid ?? ''); parent; parent = nodes.get(parent.parentUid ?? '')) {
            if (parent.trashTime) {
                return true;
            }
        }
        return false;
    };
    const hasActiveSibling = (node: NodeEntity) =>
        [...nodes.values()].some(
            (other) =>
                other.uid !== node.uid &&
                other.parentUid === node.parentUid &&
                !other.trashTime &&
                nameOf(other) === nameOf(node)
        );

    drive.restoreNodes = async function* (uids) {
        for (const uid of uids.map(uidOf)) {
            const node = nodes.get(uid);
            if (!node) {
                // A `NotFoundAPIError` in the SDK, a `ValidationError` it does not export.
                yield { uid, ok: false, error: new ValidationError('File or folder not found', 2501) };
            } else if (hasTrashedAncestor(node)) {
                const message = 'This file or folder is no longer available. A parent folder has been deleted.';
                yield { uid, ok: false, error: Object.assign(new ServerError(message), { code: 2511 }) };
            } else if (hasActiveSibling(node)) {
                yield {
                    uid,
                    ok: false,
                    error: new ValidationError('A file or folder with that name already exists', 2500),
                };
            } else {
                nodes.set(uid, { ...node, trashTime: undefined });
                yield { uid, ok: true };
            }
        }
    };
};
