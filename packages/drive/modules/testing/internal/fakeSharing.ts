import type {
    Member,
    NodeEntity,
    ShareNodeSettings,
    ShareResult,
    ShareURLAccessSettingsObject,
    URLAccess,
    UnshareNodeSettings,
} from '@protontech/drive-sdk';

import { MemberRole, ValidationError } from '../../../sdk';

/** A user the node is shared with, who accepted: their email and role. */
export type FakeShareMember = { email: string; role: MemberRole };

const emptyShare = { protonInvitations: [], nonProtonInvitations: [], members: [], editorsCanShare: false };

// Public links and members of a fake client, served as the SDK does (no invites: they throw). Links are `https://drive.proton.me/urls/TOKEN<n>#PASSWORD<n>`.
export const createFakeSharing = ({ author }: { author: string }) => {
    const sharing = new Map<string, ShareResult>();
    let createdLinks = 0;
    let addedMembers = 0;

    const setMembers = (uid: string, members: FakeShareMember[]) => {
        const current = sharing.get(uid);
        const added = members.map(({ email, role }): Member => {
            addedMembers += 1;
            return {
                uid: `member-${addedMembers}`,
                invitationTime: new Date('2024-01-01T00:00:00Z'),
                addedByEmail: { ok: true, value: author },
                inviteeEmail: email,
                role,
            };
        });
        sharing.set(uid, { ...emptyShare, ...current, members: [...(current?.members ?? []), ...added] });
    };

    // As the SDK: a user already a member gets the new role. Inviting someone new is not faked.
    const setMemberRoles = (uid: string, users: NonNullable<ShareNodeSettings['users']>) => {
        const current = sharing.get(uid);
        const notInvitingError = () =>
            new Error('Inviting users is not supported by the fake: stub shareNode in the test');
        if (!current) {
            throw notInvitingError();
        }
        const members = [...current.members];
        for (const user of users) {
            const { email, role } = typeof user === 'string' ? { email: user, role: MemberRole.Viewer } : user;
            const index = members.findIndex((member) => member.inviteeEmail === email);
            if (index === -1) {
                throw notInvitingError();
            }
            members[index] = { ...members[index], role };
        }
        const result = { ...current, members };
        sharing.set(uid, result);
        return result;
    };

    // As the backend: the link keeps its URL (token and generated password) when its settings change.
    const setUrlAccess = (uid: string, { role, customPassword, expiration }: ShareURLAccessSettingsObject) => {
        const current = sharing.get(uid);
        const existing = current?.urlAccess;
        if (!existing) {
            createdLinks += 1;
        }
        const urlAccess: URLAccess = {
            uid: existing?.uid ?? `url-${createdLinks}`,
            creationTime: existing?.creationTime ?? new Date('2024-01-02T00:00:00Z'),
            url: existing?.url ?? `https://drive.proton.me/urls/TOKEN${createdLinks}#PASSWORD${createdLinks}`,
            numberOfInitializedDownloads: existing?.numberOfInitializedDownloads ?? 0,
            role,
            // An empty custom password removes it.
            customPassword: customPassword || undefined,
            expirationTime: expiration,
        };
        const result: ShareResult = { ...emptyShare, ...current, urlAccess };
        sharing.set(uid, result);
        return result;
    };

    const shareNode = (uid: string, settings: ShareNodeSettings) => {
        // As the SDK, before creating anything.
        if (
            typeof settings.urlAccess === 'object' &&
            settings.urlAccess.expiration &&
            settings.urlAccess.expiration < new Date()
        ) {
            throw new ValidationError('Expiration date cannot be in the past');
        }
        if (settings.users) {
            setMemberRoles(uid, settings.users);
        }
        if (settings.urlAccess) {
            // As the SDK: `true` sets a viewer link, on an existing link too.
            return setUrlAccess(uid, settings.urlAccess === true ? { role: MemberRole.Viewer } : settings.urlAccess);
        }
        const current = sharing.get(uid);
        if (!current) {
            throw new Error(`Node ${uid} is not shared`);
        }
        return current;
    };

    // As the SDK: removes the members and the link asked for, and the whole share once nothing is left in it.
    const unshareNode = (uid: string, settings?: UnshareNodeSettings) => {
        const current = sharing.get(uid);
        const users = settings?.users ?? [];
        if (users.some((email) => !current?.members.some((member) => member.inviteeEmail === email))) {
            throw new Error(
                'Removing users who are not members is not supported by the fake: stub unshareNode in the test'
            );
        }
        // Without settings, the whole share goes.
        const result: ShareResult | undefined = current &&
            settings && {
                ...current,
                members: current.members.filter((member) => !users.includes(member.inviteeEmail)),
                urlAccess: settings.urlAccess === 'remove' ? undefined : current.urlAccess,
            };
        if (!result || (!result.urlAccess && result.members.length === 0)) {
            sharing.delete(uid);
            return undefined;
        }
        sharing.set(uid, result);
        return result;
    };

    // The node flags follow its sharing, as the SDK reads them from the share.
    const withSharing = <T extends Pick<NodeEntity, 'uid' | 'isShared' | 'isSharedByUrl'>>(node: T): T => {
        const result = sharing.get(node.uid);
        return { ...node, isShared: !!result, isSharedByUrl: !!result?.urlAccess };
    };

    return {
        /** Drops the sharing of a removed node. */
        forget: (uid: string) => sharing.delete(uid),
        getSharingInfo: (uid: string) => sharing.get(uid),
        isShared: (uid: string) => sharing.has(uid),
        setMembers,
        setUrlAccess,
        shareNode,
        unshareNode,
        withSharing,
        /** The shared nodes, in the order they were shared. */
        uids: () => [...sharing.keys()],
    };
};
