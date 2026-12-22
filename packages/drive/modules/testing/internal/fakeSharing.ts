import type {
    NodeEntity,
    ShareNodeSettings,
    ShareResult,
    ShareURLAccessSettingsObject,
    URLAccess,
    UnshareNodeSettings,
} from '@protontech/drive-sdk';

import { MemberRole, ValidationError } from '../../../sdk';

// Public links of a fake client, served as the SDK does (no invites: they throw). Links are `https://drive.proton.me/urls/TOKEN<n>#PASSWORD<n>`.
export const createFakeSharing = () => {
    const sharing = new Map<string, ShareResult>();
    let createdLinks = 0;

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
        const result: ShareResult = {
            protonInvitations: [],
            nonProtonInvitations: [],
            members: [],
            editorsCanShare: false,
            ...current,
            urlAccess,
        };
        sharing.set(uid, result);
        return result;
    };

    const shareNode = (uid: string, settings: ShareNodeSettings) => {
        if (settings.users) {
            throw new Error('Inviting users is not supported by the fake: stub shareNode in the test');
        }
        // As the SDK, before creating anything.
        if (
            typeof settings.urlAccess === 'object' &&
            settings.urlAccess.expiration &&
            settings.urlAccess.expiration < new Date()
        ) {
            throw new ValidationError('Expiration date cannot be in the past');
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

    const unshareNode = (uid: string, settings?: UnshareNodeSettings) => {
        if (settings?.users) {
            throw new Error('Removing users is not supported by the fake: stub unshareNode in the test');
        }
        const current = sharing.get(uid);
        // Without settings, the whole share goes; with `urlAccess: 'remove'`, the link (and the share with it).
        const result: ShareResult | undefined = current &&
            settings && { ...current, urlAccess: settings.urlAccess === 'remove' ? undefined : current.urlAccess };
        if (!result?.urlAccess) {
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
        setUrlAccess,
        shareNode,
        unshareNode,
        withSharing,
        /** The shared nodes, in the order they were shared. */
        uids: () => [...sharing.keys()],
    };
};
