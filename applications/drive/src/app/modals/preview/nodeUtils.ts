import { parseAdditionalMetadata } from '@proton/drive/modules/extendedAttributes/metadataParser/parseAdditionalMetadata';
import type { NodeEntity } from '@proton/drive/sdk';
import { sanitizeMimeType } from '@proton/shared/lib/helpers/mimetype';

export { getNodeName } from '@proton/drive/modules/nodes';

// TODO: create node module with high-level helpers and unify usage across the app

/**
 * The node media type comes from the API and is untrusted: it is reduced to one valid,
 * lowercased `type/subtype`, or `application/octet-stream`, before it picks a preview.
 */
export function getNodeMimeType(node?: NodeEntity): string | undefined {
    if (!node?.mediaType) {
        return undefined;
    }

    return sanitizeMimeType(node.mediaType);
}

export function getSharedStatus(node?: NodeEntity): '' | 'shared' | 'inactive' | undefined {
    if (!node) {
        return undefined;
    }

    if (!node.isShared) {
        return '';
    }
    if (node.trashTime) {
        return 'inactive';
    }
    return 'shared';
}

export function getNodeActiveRevisionUid(node?: NodeEntity): string | undefined {
    if (!node) {
        return undefined;
    }

    return node.activeRevision?.uid;
}

/**
 * Clear-text media duration (seconds) captured at upload time. Needed for the
 * MSE seek bar: a fragmented MP4 carries no duration of its own, so MSE only
 * knows what it has buffered unless we feed it this value.
 */
export function getNodeMediaDuration(node?: NodeEntity): number | undefined {
    if (!node?.activeRevision) {
        return undefined;
    }
    return parseAdditionalMetadata(node.activeRevision.claimedAdditionalMetadata).media?.duration;
}
