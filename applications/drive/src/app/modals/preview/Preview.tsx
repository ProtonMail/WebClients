import { lazy } from 'react';

import { useSharingModal } from '@proton/drive/modals/sharingModal';
import { useFlagsDriveLumo, useFlagsDriveSheet } from '@proton/drive/modules/flags';
import FilePreview from '@proton/file-preview/FilePreview';
import NavigationControl from '@proton/file-preview/NavigationControl';

import { loadPreviewThumbnail } from '../../lumo/loadPreviewThumbnail';
import type { OpenFile } from '../../lumo/toolModule';
import { useLumoDriveConfig } from '../../lumo/useLumoDriveConfig';
import { useDetailsModal } from '../../modals/DetailsModal';
import { VideoDiagnosticsButton } from './VideoDiagnosticsButton';
import type { Drive } from './interface';
import { isDriveWithSharing } from './interface';
import { SignatureInformation, SignatureStatus } from './signatures';
import { usePreviewState } from './usePreviewState';

const FilePreviewAssistant = lazy(() =>
    import(/* webpackChunkName: "file-preview-assistant" */ '@proton/llm/lib/lumoAgent/ui/FilePreviewAssistant').then(
        (module) => ({ default: module.FilePreviewAssistant })
    )
);

export interface PreviewProps {
    nodeUid: string;
    revisionUid?: string;
    // Entire list of previewable images in the current view
    previewableNodeUids?: string[];
    drive: Drive;
    onNodeChange?: (nodeUid: string) => void;
    verifySignatures?: boolean;
    canOpenInDocs?: boolean;
    canOpenDetails?: boolean;
    /** Opt in to the Lumo assistant. Off by default: it needs an authenticated session. */
    canAskLumo?: boolean;
    onClose: () => void;
    date?: Date;

    /**
     * @deprecated It is to connect preview to the legacy Drive photo section.
     * Once the Photos SDK is fully ready, we will remove this and use SDK directly.
     */
    photos?: PhotosProps;
}

type PhotosProps = {
    date?: number;
    isFavorite?: boolean;
    onFavorite?: () => void;
    onSelectCover?: () => void;
    isForPhotos?: boolean;
};

export function Preview({
    drive,
    nodeUid,
    revisionUid,
    previewableNodeUids,
    onNodeChange,
    verifySignatures = true,
    canOpenInDocs = true,
    canOpenDetails = true,
    canAskLumo = false,
    onClose,
    date,
    photos,
}: PreviewProps) {
    const preview = usePreviewState({
        drive,
        nodeUid,
        revisionUid,
        previewableNodeUids,
        onNodeChange,
        verifySignatures,
    });

    // Ensure Photos version of the preview is used in the photo section.
    // Handle automatically once Photos SDK is used directly.
    if (photos) {
        photos.isForPhotos = true;
    }

    const { detailsModal, showDetailsModal } = useDetailsModal();

    const sheetsEnabled = useFlagsDriveSheet();

    const { isDriveLumoEnabled } = useFlagsDriveLumo();

    const { sharingModal, showSharingModal } = useSharingModal();

    const onDetails = () => {
        showDetailsModal({ nodeUid: preview.node.nodeUid, drive });
    };
    const sharingDrive = isDriveWithSharing(drive) ? drive : undefined;
    const onShare =
        preview.canShare && sharingDrive
            ? () => showSharingModal({ nodeUid: preview.node.nodeUid, drive: sharingDrive })
            : undefined;

    const openFile: OpenFile | undefined = preview.node.name
        ? {
              nodeUid: preview.node.nodeUid,
              name: preview.node.name,
              mediaType: preview.node.mediaType,
              size: preview.node.displaySize,
              contents: preview.content.data,
              loadViewableImage: () =>
                  loadPreviewThumbnail(drive, preview.node.nodeUid, preview.node.activeRevisionUid),
          }
        : undefined;
    const lumoConfig = useLumoDriveConfig({ openFile });

    return (
        <>
            <FilePreview
                ref={preview.rootRef}
                videoDiagnostics={
                    preview.diagnostics && (
                        <VideoDiagnosticsButton key={preview.node.nodeUid} diagnostics={preview.diagnostics} />
                    )
                }
                isMetaLoading={preview.isLoading}
                isLoading={preview.isContentLoading}
                error={preview.errorMessage}
                contents={preview.content.data}
                fileName={preview.node.name}
                mimeType={preview.content.mimeType}
                sharedStatus={preview.node.sharedStatus}
                fileSize={preview.node.displaySize}
                onClose={onClose}
                onDownload={preview.actions.downloadFile}
                videoStreaming={preview.content.videoStreaming}
                onSave={preview.actions.saveFile}
                onDetails={canOpenDetails ? onDetails : undefined}
                onShare={onShare}
                onOpenInDocs={canOpenInDocs ? preview.actions.openInDocs : undefined}
                imgThumbnailUrl={preview.content.thumbnailUrl}
                navigationControls={
                    preview.navigation && (
                        <NavigationControl
                            current={preview.navigation.currentPosition}
                            total={preview.navigation.totalCount}
                            rootRef={preview.rootRef}
                            onPrev={preview.navigation.loadPrevious}
                            onNext={preview.navigation.loadNext}
                        />
                    )
                }
                signatureStatus={<SignatureStatus contentSignatureIssue={preview.node.contentSignatureIssueLabel} />}
                signatureConfirmation={
                    preview.node.contentSignatureIssueLabel && (
                        <SignatureInformation contentSignatureIssue={preview.node.contentSignatureIssueLabel} />
                    )
                }
                sheetsEnabled={sheetsEnabled}
                date={date}
                lumoAssistant={
                    canAskLumo && isDriveLumoEnabled
                        ? {
                              conversationKey: preview.node.nodeUid,
                              renderPanel: ({ onClose }) => (
                                  <FilePreviewAssistant config={lumoConfig} onClose={onClose} />
                              ),
                          }
                        : undefined
                }
                {...photos}
            />
            {detailsModal}
            {sharingModal}
        </>
    );
}
