import type { NodeEntity, Revision, RevisionOrUid } from '@protontech/drive-sdk';

import { RevisionState, ServerError, ValidationError } from '../../../sdk';
import type { FakeDriveClient } from './fakeDriveClients';

const uidOf = (revision: RevisionOrUid) => (typeof revision === 'string' ? revision : revision.uid);

// The SDK throws an `APICodeError` for 2511, which it does not export: this is its parent class, with the same code.
const incompatibleState = (message: string) => Object.assign(new ServerError(message), { code: 2511 });

/**
 * The versions of the files of a fake volume, served as the backend (Slim-API `RevisionRestorer` and
 * `RevisionDeleter`) and the SDK do. A file lists its active revision, then its earlier ones, newest first.
 * Restoring an earlier revision makes a copy of it, created now, the active revision: the earlier one stays, and the
 * active one becomes an earlier one. Deleting removes an earlier revision; the active one can be neither deleted
 * nor restored.
 */
export const serveRevisions = (drive: FakeDriveClient, nodes: Map<string, NodeEntity>) => {
    // Node uid → its earlier revisions.
    const earlier = new Map<string, Revision[]>();
    const earlierOf = (nodeUid: string) =>
        [...(earlier.get(nodeUid) ?? [])].sort((a, b) => b.creationTime.getTime() - a.creationTime.getTime());

    /** Keeps `revision` as an earlier version of the file `nodeUid`. */
    const supersede = (nodeUid: string, revision: Revision) => {
        earlier.set(nodeUid, [...(earlier.get(nodeUid) ?? []), { ...revision, state: RevisionState.Superseded }]);
    };

    /** The revision `revisionUid` and the file it belongs to, active or earlier. */
    const findRevision = (revisionUid: string) => {
        for (const node of nodes.values()) {
            if (node.activeRevision?.uid === revisionUid) {
                return { node, revision: node.activeRevision, isActive: true };
            }
            const revision = earlier.get(node.uid)?.find((candidate) => candidate.uid === revisionUid);
            if (revision) {
                return { node, revision, isActive: false };
            }
        }
        return undefined;
    };

    drive.iterateRevisions = async function* (nodeOrUid) {
        const nodeUid = typeof nodeOrUid === 'string' ? nodeOrUid : nodeOrUid.uid;
        const node = nodes.get(nodeUid);
        if (!node?.activeRevision) {
            throw new ValidationError('File not found', 2501);
        }
        yield node.activeRevision;
        yield* earlierOf(nodeUid);
    };

    let restored = 0;
    drive.restoreRevision = async (revisionOrUid) => {
        const found = findRevision(uidOf(revisionOrUid));
        if (!found) {
            throw new ValidationError('This file is no longer accessible.', 2501);
        }
        if (found.isActive) {
            throw incompatibleState('Revision to restore must be in obsolete state');
        }
        const { node, revision } = found;
        restored += 1;
        const copy = {
            ...revision,
            uid: `${node.uid}~restored-${restored}`,
            state: RevisionState.Active,
            creationTime: new Date(),
        };
        if (node.activeRevision) {
            supersede(node.uid, node.activeRevision);
        }
        nodes.set(node.uid, { ...node, activeRevision: copy });
    };

    drive.deleteRevision = async (revisionOrUid) => {
        const found = findRevision(uidOf(revisionOrUid));
        if (!found) {
            throw new ValidationError('Revision not found', 2501);
        }
        if (found.isActive) {
            throw incompatibleState('Cannot delete active revision');
        }
        const { node, revision } = found;
        earlier.set(
            node.uid,
            earlierOf(node.uid).filter((candidate) => candidate.uid !== revision.uid)
        );
    };

    return { supersede, findRevision };
};
