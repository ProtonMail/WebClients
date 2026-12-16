import type { MutableRefObject, Ref } from 'react';
import { forwardRef, useEffect, useRef, useState } from 'react';

import { Portal } from '@proton/atoms/Portal/Portal';
import FilePreview from '@proton/file-preview/FilePreview';
import NavigationControl from '@proton/file-preview/NavigationControl';
import type { MessageStateWithData, OutsideKey } from '@proton/mail-message/store/messages/messagesTypes';
import { couldPotentiallyBeRenderedAsSVG } from '@proton/shared/lib/helpers/mimetype';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import { MAIL_VERIFICATION_STATUS } from '@proton/shared/lib/mail/constants';

import { useDownload, usePreview } from '../../../../hooks/attachments/useDownload';
import AttachmentPreviewSaveToDriveButton from './AttachmentPreviewSaveToDriveButton';

export interface AttachmentPreviewControls {
    preview: (attachment: Attachment) => void;
}

interface Preview {
    attachment: Attachment;
    contents?: Uint8Array<ArrayBuffer>[];
}

interface Props {
    attachments: Attachment[];
    message: MessageStateWithData;
    onDownload: (attachment: Attachment, verificationStatus: MAIL_VERIFICATION_STATUS) => void;
    outsideKey?: OutsideKey;
    /** Shows Save to Drive in the viewer's top bar. */
    onSaveToDrive?: (attachment: Attachment) => Promise<void>;
}

const AttachmentPreview = (
    { attachments, message, onDownload, outsideKey, onSaveToDrive }: Props,
    ref: Ref<AttachmentPreviewControls | undefined>
) => {
    const { handlePreview: preview, confirmDownloadModal: confirmPreviewModal } = usePreview();
    const { handleDownload: download, confirmDownloadModal } = useDownload();

    const [previewing, setPreviewing] = useState<Preview>();

    const rootRef = useRef<HTMLDivElement>(null);

    const handlePreview = async (attachment: Attachment) => {
        setPreviewing({
            attachment,
        });
        const download = await preview(message, attachment, outsideKey);
        setPreviewing((previewing) => {
            // Preview can be closed or changed during download;
            if (previewing === undefined || previewing.attachment !== attachment) {
                return previewing;
            }

            // Don't preview unverified attachments, and never render SVGs: rendering an SVG
            // (even sanitized) in a browsing context is a security risk. Blanking the MIME
            // type makes FilePreview fall back to the "no preview available" screen, exactly
            // like any other unpreviewable file (e.g. an executable).
            if (
                download.verificationStatus === MAIL_VERIFICATION_STATUS.SIGNED_AND_INVALID ||
                couldPotentiallyBeRenderedAsSVG(attachment.MIMEType || '')
            ) {
                return {
                    // Overriding mime type to prevent opening any visualizer with empty data, especially needed for pdfs
                    attachment: { ...attachment, MIMEType: '' },
                    contents: [],
                };
            }

            return { ...previewing, contents: [download.data] };
        });

        onDownload(attachment, download.verificationStatus);
    };

    useEffect(() => {
        (ref as MutableRefObject<AttachmentPreviewControls>).current = {
            preview: handlePreview,
        };
    });

    if (!previewing) {
        return null;
    }

    const current = attachments.findIndex((attachment) => attachment.ID === previewing.attachment.ID) + 1;
    const total = attachments.length;
    // The original, not the previewed copy, whose type is blanked on a badly signed file or an SVG
    const originalAttachment = attachments[current - 1];

    const handleNext = () => handlePreview(attachments[current]);
    const handlePrevious = () => handlePreview(attachments[current - 2]);
    const handleClose = () => setPreviewing(undefined);
    const handleDownload = async () => {
        const { attachment } = previewing;
        const verificationStatus = await download(message, attachment, outsideKey);
        onDownload(attachment, verificationStatus);
    };

    return (
        <Portal>
            <FilePreview
                isLoading={!previewing.contents}
                contents={previewing.contents}
                fileName={previewing.attachment?.Name}
                mimeType={previewing.attachment?.MIMEType}
                fileSize={previewing.attachment?.Size}
                onClose={handleClose}
                onDownload={handleDownload}
                downloadFeedback
                additionalAction={
                    onSaveToDrive && originalAttachment ? (
                        <AttachmentPreviewSaveToDriveButton
                            attachment={originalAttachment}
                            onSaveToDrive={onSaveToDrive}
                        />
                    ) : undefined
                }
                ref={rootRef}
                navigationControls={
                    <NavigationControl
                        current={current}
                        total={total}
                        rootRef={rootRef}
                        onNext={handleNext}
                        onPrev={handlePrevious}
                    />
                }
            />
            {confirmPreviewModal}
            {confirmDownloadModal}
        </Portal>
    );
};

export default forwardRef(AttachmentPreview);
