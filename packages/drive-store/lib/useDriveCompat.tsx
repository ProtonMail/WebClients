import type { DocumentType } from '../store/_documents/useOpenDocument';
import type { NodeMeta } from './NodeMeta';
import type { DocumentNodeMeta } from './_documents/interface';
import { useDocuments } from './_documents/useDocuments';
import { useMyFiles } from './_shares/useMyFiles';
import { useResolveShareId } from './_shares/useResolveShare';

export interface DriveCompat {
    /**
     * Creates an empty document node (document shell).
     *
     * @param parentMeta The parent node where the new node will be located.
     */
    createDocumentNode: (parentMeta: NodeMeta, name: string, documentType: DocumentType) => Promise<DocumentNodeMeta>;

    /**
     * Gets the node identifier for My Files.
     *
     * Temporary utility function, subject to change :)
     */
    getMyFilesNodeMeta: () => Promise<NodeMeta>;
}

export const useDriveCompat = (): DriveCompat => {
    const { withResolveShareId } = useResolveShareId();
    const { createDocumentNode } = useDocuments();
    const { getMyFilesNodeMeta } = useMyFiles();

    return {
        // No feature parity in Drive SDK - has to be done in Realtime SDK
        createDocumentNode: withResolveShareId(createDocumentNode),
        getMyFilesNodeMeta,
    };
};
