import type { NodeEntity, ProtonInvitation, ProtonInvitationWithNode } from '@protontech/drive-sdk';

import { MemberRole, NodeType } from '../../../sdk';
import type { FakeDriveClient, FakeDrivePhotosClient } from './fakeDriveClients';
import { createMockNodeEntity } from './nodeEntity';

/**
 * A node another user shares with the test user, in the shape of the e2e `share.members` of quark: `permissions` as
 * quark takes them, `invitation` for an invitation not accepted yet (quark's `invitationState: 'pending'`).
 */
export type FakeSharedWithMeItem = {
    name: string;
    mime?: string;
    /** A folder, empty. */
    children?: Record<string, never>;
    permissions?: 'read' | 'read_write';
    invitation?: true;
    /** The owner's email, `owner@example.com` by default. */
    sharedBy?: string;
};

const INVITE_TIME = new Date('2024-03-01T00:00:00Z');

/**
 * Serves on `drive` the nodes another user shares with `invitee`, from `items`: the shared nodes (Shared with me) and
 * the pending invitations, which the test user accepts or rejects, and leaves the shared nodes. A node `<key>` has the
 * uid `other~<key>` and is the root of the share `shared-<key>`; its invitation is `shared-<key>~invitation-<key>`.
 * Other nodes go to the client as before. No saved link (bookmark) yet, and nothing shared in Photos.
 */
export const serveSharedWithMe = (
    { drive, photos }: { drive: FakeDriveClient; photos: FakeDrivePhotosClient },
    items: Record<string, FakeSharedWithMeItem>,
    { invitee }: { invitee: string }
) => {
    const nodes = new Map<string, NodeEntity>();
    const sharedWithMe = new Set<string>();
    const invitations = new Map<string, ProtonInvitationWithNode>();

    for (const [key, item] of Object.entries(items)) {
        const sharedBy = item.sharedBy ?? 'owner@example.com';
        const author: NodeEntity['keyAuthor'] = { ok: true, value: sharedBy };
        const role = item.permissions === 'read_write' ? MemberRole.Editor : MemberRole.Viewer;
        const isFolder = !!item.children;
        const node = createMockNodeEntity({
            uid: `other~${key}`,
            name: { ok: true, value: item.name },
            keyAuthor: author,
            nameAuthor: author,
            ownedBy: { email: sharedBy },
            directRole: role,
            type: isFolder ? NodeType.Folder : NodeType.File,
            mediaType: isFolder ? undefined : (item.mime ?? 'application/octet-stream'),
            activeRevision: isFolder ? undefined : createMockNodeEntity().activeRevision,
            isShared: true,
            deprecatedShareId: `shared-${key}`,
            membership: { role, inviteTime: INVITE_TIME, sharedBy: author, acceptedBy: { ok: true, value: invitee } },
        });
        nodes.set(node.uid, node);
        if (!item.invitation) {
            sharedWithMe.add(node.uid);
            continue;
        }
        const uid = `shared-${key}~invitation-${key}`;
        invitations.set(uid, {
            uid,
            invitationTime: INVITE_TIME,
            addedByEmail: { ok: true, value: sharedBy },
            inviteeEmail: invitee,
            role,
            node: { uid: node.uid, name: node.name, type: node.type, mediaType: node.mediaType },
        });
    }

    const invitationOf = (invitation: string | ProtonInvitation) => {
        const found = invitations.get(typeof invitation === 'string' ? invitation : invitation.uid);
        if (!found) {
            throw new Error('Unknown invitation: an already answered one is not served yet');
        }
        return found;
    };

    const { getNode, iterateNodes } = drive;
    drive.getNode = async (node) => nodes.get(typeof node === 'string' ? node : node.uid) ?? getNode.call(drive, node);
    drive.iterateNodes = async function* (uids, signal) {
        for (const uid of uids) {
            const node = nodes.get(typeof uid === 'string' ? uid : uid.uid);
            if (node) {
                yield node;
            } else {
                yield* iterateNodes.call(drive, [uid], signal);
            }
        }
    };
    const { iterateSharedWithMeNodeUids } = drive;
    drive.iterateSharedWithMeNodeUids = async function* (signal) {
        yield* iterateSharedWithMeNodeUids.call(drive, signal);
        yield* sharedWithMe;
    };
    drive.leaveSharedNode = async (node) => {
        sharedWithMe.delete(typeof node === 'string' ? node : node.uid);
    };
    drive.iterateInvitations = async function* () {
        yield* invitations.values();
    };
    drive.acceptInvitation = async (invitation) => {
        const found = invitationOf(invitation);
        invitations.delete(found.uid);
        sharedWithMe.add(found.node.uid);
    };
    drive.rejectInvitation = async (invitation) => {
        invitations.delete(invitationOf(invitation).uid);
    };
    drive.iterateBookmarks = async function* () {
        yield* [];
    };
    photos.iterateSharedWithMeNodeUids = async function* () {
        yield* [];
    };
};
