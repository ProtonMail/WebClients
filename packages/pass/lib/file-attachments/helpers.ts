import { uint8ArrayToUtf8String, utf8StringToUint8Array } from '@protontech/crypto/utils';

import { getHashCode } from '@proton/shared/lib/helpers/string';

import type { ItemFileOutput } from '../../types/api/pass';
import type { ItemKey } from '../../types/crypto/pass-types';
import type { FileAttachmentValues, FileDescriptor } from '../../types/data/files';
import type { Maybe } from '../../types/utils';
import { truthy } from '../../utils/fp/predicates';
import { logger } from '../../utils/logger';
import { PassCrypto } from '../crypto';
import { decodeFileMetadata } from './file-proto.transformer';

export const isFileForRevision = (revision: number) => (file: FileDescriptor) =>
    revision >= file.revisionAdded && (!file.revisionRemoved || revision < file.revisionRemoved);

const intoFileDescriptor =
    (decryptMetadata: (file: ItemFileOutput) => Promise<Uint8Array<ArrayBuffer>>) =>
    async (file: ItemFileOutput): Promise<Maybe<FileDescriptor>> => {
        try {
            const descriptor = decodeFileMetadata(await decryptMetadata(file));

            return {
                ...descriptor,
                fileID: file.FileID,
                size: file.Size,
                chunks: file.Chunks,
                revisionAdded: file.RevisionAdded,
                revisionRemoved: file.RevisionRemoved ?? null,
                fileUID: file.PersistentFileUID,
                encryptionVersion: file.EncryptionVersion ?? 1,
            };
        } catch (err) {
            logger.warn('File metadata could not be opened', err);
        }
    };

const openFileDescriptors =
    (decryptMetadata: (file: ItemFileOutput) => Promise<Uint8Array<ArrayBuffer>>) =>
    async (files: ItemFileOutput[]): Promise<FileDescriptor[]> =>
        (await Promise.all(files.map(intoFileDescriptor(decryptMetadata)))).filter(truthy);

export const intoFileDescriptors = async (shareId: string, files: ItemFileOutput[], itemKey: ItemKey) =>
    openFileDescriptors((file) => PassCrypto.openFileDescriptor({ file, itemKey, shareId }))(files);

export const intoPublicFileDescriptors = async (files: ItemFileOutput[], itemKey: string, linkKey: string) =>
    openFileDescriptors((file) =>
        PassCrypto.openSecureLinkFileDescriptor({
            encryptedFileKey: file.FileKey,
            encryptedItemKey: itemKey,
            encryptedMetadata: file.Metadata,
            encryptionVersion: file.EncryptionVersion ?? 1,
            fileID: file.FileID,
            linkKey,
        })
    )(files);

export const fileAttachmentBuilder = ({
    toAdd = [],
    toRemove = [],
    toRestore = [],
}: Partial<FileAttachmentValues['files']> = {}) => ({
    toAdd,
    toRemove,
    toRestore,
});

const FILE_RE = /(.*)(\.[^.]+$)/;
export type FileParts = { base: string; ext: string };

export const sanitizeFileName = (filename: string) => filename.replace(/[\/\\]/g, '_').trim();

export const validateFileName = (filename: string) => {
    if (!filename) return false;
    if (/^\.+$/.test(filename)) return false;
    return true;
};

export const getFileParts = (filename: string): FileParts => {
    const match = filename.match(FILE_RE);
    if (!match) return { base: filename, ext: '' };

    return { base: match[1], ext: match[2] };
};

export const getExportFileName =
    (shareId: string) =>
    (file: FileDescriptor): string => {
        const parts = getFileParts(file.name);
        const shareHash = Math.abs(getHashCode(shareId)).toString(16);
        const fileIdHash = Math.abs(getHashCode(file.fileID)).toString(16);
        const exportId = `${shareHash}${fileIdHash}`;

        return `${parts.base}.${exportId}${parts.ext}`;
    };

/** Safari extensions require `application/octet-stream`
 * to trigger a download from an extension page. */
export const mimetypeForDownload = (mimeType: string) => {
    if (BUILD_TARGET === 'safari') return 'application/octet-stream';
    return mimeType;
};

export type FileParam = { file: string };
export type FileRef = { filename: string; mimeType: string; ref: string };

export const intoFileParam = (fileRef: FileRef): string => utf8StringToUint8Array(JSON.stringify(fileRef)).toBase64();
export const intoFileRef = (param: string): FileRef => JSON.parse(uint8ArrayToUtf8String(Uint8Array.fromBase64(param)));
