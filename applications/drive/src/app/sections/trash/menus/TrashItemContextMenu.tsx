import { NodeType, getDrivePerNodeType } from '@proton/drive/sdk';

import { ItemContextMenu } from '../../../legacy/components/sections/ContextMenu/ItemContextMenu';
import type { Drive } from '../../../modals/preview/interface';
import type { ContextMenuPosition } from '../../../modules/contextMenu';
import { DownloadManager } from '../../../modules/download/DownloadManager';
import { isDrivePreviewAvailable } from '../../../utils/isPreviewOrFallbackAvailable';
import { DetailsButton } from '../../commonButtons/DetailsButton';
import { DownloadButton } from '../../commonButtons/DownloadButton';
import { PreviewButton } from '../../commonButtons/PreviewButton';
import { DeletePermanentlyButton } from '../statelessComponents/DeletePermanentlyButton';
import { RestoreButton } from '../statelessComponents/RestoreButton';
import type { TrashItem } from '../useTrash.store';

interface Props {
    anchorRef: React.RefObject<HTMLElement | null>;
    isOpen: boolean;
    position: ContextMenuPosition | undefined;
    open: () => void;
    close: () => void;
    selectedItems: TrashItem[];
    onRestore: (items: TrashItem[]) => void;
    onDelete: (items: TrashItem[]) => void;
    onPreview: (props: {
        deprecatedContextShareId: string;
        nodeUid: string;
        canOpenInDocs: boolean;
        drive: Drive;
    }) => void;
    showDetailsModal: (props: { nodeUid: string }) => void;
    showFilesDetailsModal: (props: { nodeUids: string[] }) => void;
}

export function TrashItemContextMenu({
    selectedItems,
    anchorRef,
    isOpen,
    position,
    open,
    close,
    onRestore,
    onDelete,
    onPreview,
    showDetailsModal,
    showFilesDetailsModal,
}: Props) {
    const selectedItem = selectedItems[0];
    const dm = DownloadManager.getInstance();
    const isFileOrPhoto = (item: TrashItem) => item.type === NodeType.File || item.type === NodeType.Photo;

    const hasPreviewAvailable =
        selectedItems.length === 1 &&
        isFileOrPhoto(selectedItem) &&
        isDrivePreviewAvailable(selectedItem.mediaType, selectedItem.size, selectedItem.name);

    const hasDownloadAvailable = selectedItems.every(isFileOrPhoto);
    const handlePreviewClick = () =>
        onPreview({
            deprecatedContextShareId: '',
            nodeUid: selectedItem.uid,
            canOpenInDocs: false,
            drive: getDrivePerNodeType(selectedItem.type),
        });

    const handleDetailsClick = () => {
        if (selectedItems.length === 1) {
            showDetailsModal({ nodeUid: selectedItem.uid });
        } else {
            showFilesDetailsModal({ nodeUids: selectedItems.map((item) => item.uid) });
        }
    };

    return (
        <ItemContextMenu isOpen={isOpen} open={open} close={close} position={position} anchorRef={anchorRef}>
            {hasPreviewAvailable && (
                <PreviewButton buttonType="contextMenu" onClick={handlePreviewClick} close={close} />
            )}
            {hasDownloadAvailable && (
                <DownloadButton
                    buttonType="contextMenu"
                    close={close}
                    onClick={() => dm.download(selectedItems.map((item) => item.uid))}
                />
            )}
            {selectedItem && <DetailsButton buttonType="contextMenu" onClick={handleDetailsClick} close={close} />}
            <RestoreButton buttonType="contextMenu" onClick={() => onRestore(selectedItems)} close={close} />
            <DeletePermanentlyButton buttonType="contextMenu" onClick={() => onDelete(selectedItems)} close={close} />
        </ItemContextMenu>
    );
}
