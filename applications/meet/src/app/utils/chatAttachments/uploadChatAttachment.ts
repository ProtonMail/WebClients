import { generateThumbnail } from '@proton/drive/public/thumbnails';
import type { Thumbnail } from '@proton/drive/sdk';
import {
    MemberRole,
    NodeType,
    NodeWithSameNameExistsValidationError,
    ThumbnailType,
    getDrive,
} from '@proton/drive/sdk';
import type { ReportMeetError } from '@proton/meet/hooks/useMeetErrorReporting';
import type { MeetChatAttachment } from '@proton/meet/types/types';
import { DAY } from '@proton/shared/lib/constants';

import { reportUnexpectedDriveError } from '../drive/driveErrors';
import { findDriveFolderUidAtPath, resolveDriveFolderUid } from '../drive/driveFolder';
import { toSendableShareUrl } from './attachmentLink';
import { getChatFilesFolderUidStorageKey } from './chatFilesFolderStorageKey';

const CHAT_FILES_FOLDER_PATH = ['Proton Meet', 'Chat files'];

const SHARE_LINK_LIFETIME_MS = 7 * DAY;

const generateThumbnails = async (file: File): Promise<Thumbnail[]> => {
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) {
        return [];
    }

    const { thumbnailsPromise } = generateThumbnail(file, file.name, file.size);
    // The generator catches processing errors, but not a failure to create its processor.
    const generated = await thumbnailsPromise.catch(() => null);

    return generated?.ok ? (generated.result?.thumbnails ?? []) : [];
};

const TRASH_ERROR_LABEL = 'Failed to trash a chat attachment';

/** Removes the public link of an uploaded chat file, which a restore from the trash would bring back, then trashes it. */
export const trashChatAttachment = async (nodeUid: string, report: ReportMeetError) => {
    const drive = getDrive();

    try {
        await drive.unshareNode(nodeUid, { urlAccess: 'remove' });
    } catch (error) {
        reportUnexpectedDriveError(report, 'Failed to remove the link of a chat attachment', error);
    }

    try {
        for await (const result of drive.trashNodes([nodeUid])) {
            if (!result.ok) {
                reportUnexpectedDriveError(report, TRASH_ERROR_LABEL, result.error);
            }
        }
    } catch (error) {
        reportUnexpectedDriveError(report, TRASH_ERROR_LABEL, error);
    }
};

const TRASH_EXPIRED_ERROR_LABEL = 'Failed to trash expired chat attachments';

/**
 * Trashes the chat files whose share link has expired, so no message can still open them: unsent files a
 * closed tab could not trash, and sent ones. A file without an expired link is the user's, not Meet's, and
 * the folder is looked up by its path, so one the user renamed or moved is left alone.
 */
export const trashExpiredChatAttachments = async ({
    signal,
    report,
}: {
    signal: AbortSignal;
    report: ReportMeetError;
}) => {
    try {
        const drive = getDrive();
        const folderUid = await findDriveFolderUidAtPath(CHAT_FILES_FOLDER_PATH, signal);

        if (!folderUid) {
            return;
        }

        const childUids: string[] = [];

        for await (const uid of drive.iterateFolderChildrenNodeUids(folderUid, undefined, signal)) {
            childUids.push(uid);
        }

        if (!childUids.length) {
            return;
        }

        const linkedBefore = Date.now() - SHARE_LINK_LIFETIME_MS;
        const linkedUids: string[] = [];

        for await (const node of drive.iterateNodes(childUids, signal)) {
            if (
                !('missingUid' in node) &&
                node.type === NodeType.File &&
                !node.trashTime &&
                node.isSharedByUrl &&
                node.creationTime.getTime() < linkedBefore
            ) {
                linkedUids.push(node.uid);
            }
        }

        const expiredUids: string[] = [];

        for (const uid of linkedUids) {
            signal.throwIfAborted();

            try {
                const expirationTime = (await drive.getSharingInfo(uid))?.urlAccess?.expirationTime;

                if (expirationTime && expirationTime.getTime() < Date.now()) {
                    expiredUids.push(uid);
                }
            } catch (error) {
                if (signal.aborted) {
                    throw error;
                }
                reportUnexpectedDriveError(report, TRASH_EXPIRED_ERROR_LABEL, error);
            }
        }

        if (!expiredUids.length) {
            return;
        }

        for await (const result of drive.trashNodes(expiredUids, signal)) {
            if (!result.ok) {
                reportUnexpectedDriveError(report, TRASH_EXPIRED_ERROR_LABEL, result.error);
            }
        }
    } catch (error) {
        if (!signal.aborted) {
            reportUnexpectedDriveError(report, TRASH_EXPIRED_ERROR_LABEL, error);
        }
    }
};

export interface UploadedChatAttachment {
    attachment: MeetChatAttachment;
    nodeUid: string;
    thumbnail?: Uint8Array<ArrayBuffer>;
}

/**
 * The returned URL carries the link password in its fragment, so it must never be logged or reported. A file
 * that was created but not shared, or whose upload was cancelled meanwhile, is moved to the trash.
 */
export const uploadChatAttachment = async ({
    file,
    userId,
    signal,
    report,
}: {
    file: File;
    userId: string;
    signal: AbortSignal;
    report: ReportMeetError;
}): Promise<UploadedChatAttachment> => {
    const drive = getDrive();
    const folderUid = await resolveDriveFolderUid({
        path: CHAT_FILES_FOLDER_PATH,
        storageKey: getChatFilesFolderUidStorageKey(userId),
        create: true,
        signal,
    });
    const thumbnails = await generateThumbnails(file);
    const metadata = { mediaType: file.type || 'application/octet-stream', expectedSize: file.size };

    const upload = async (name: string) => {
        const uploader = await drive.getFileUploader(folderUid, name, metadata, signal);
        const controller = await uploader.uploadFromStream(file.stream(), thumbnails);
        const { nodeUid } = await controller.completion();

        return nodeUid;
    };

    let nodeUid: string;

    try {
        nodeUid = await upload(file.name);
    } catch (error) {
        if (!(error instanceof NodeWithSameNameExistsValidationError)) {
            throw error;
        }

        nodeUid = await upload(await drive.getAvailableName(folderUid, file.name, NodeType.File));
    }

    try {
        signal.throwIfAborted();

        const expiration = new Date(Date.now() + SHARE_LINK_LIFETIME_MS);
        const { urlAccess } = await drive.shareNode(nodeUid, {
            urlAccess: { role: MemberRole.Viewer, expiration },
        });

        const url = urlAccess?.url && toSendableShareUrl(urlAccess.url);
        if (!url) {
            throw new Error('Drive returned no public link for the chat attachment');
        }

        signal.throwIfAborted();

        return {
            attachment: { url, expires: Math.floor(expiration.getTime() / 1000) },
            nodeUid,
            thumbnail: thumbnails.find(({ type }) => type === ThumbnailType.Type1)?.thumbnail,
        };
    } catch (error) {
        await trashChatAttachment(nodeUid, report);
        throw error;
    }
};
