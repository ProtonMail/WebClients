import { useEffect, useRef, useState } from 'react';

import { c, msgid } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { FeatureCode } from '@proton/features/interface';
import useFeature from '@proton/features/useFeature';
import { IcArrowDownLine } from '@proton/icons/icons/IcArrowDownLine';
import { AttachmentAction } from '@proton/mail-composer/attachments/attachmentListTypes';
import { isDummyAttachmentUpload } from '@proton/mail-composer/hooks/composer/useAttachments/helpers';
import { useHasScroll } from '@proton/mail-composer/hooks/useHasScroll';
import type { AttachmentListProps as Props } from '@proton/mail-composer/host/composerMessageHost';
import { canPreviewAttachment } from '@proton/mail-message/helpers/attachment/attachment';
import { getAttachmentCounts } from '@proton/mail-message/helpers/message/messages';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import type { SimpleMap } from '@proton/shared/lib/interfaces/utils';
import type { MAIL_VERIFICATION_STATUS } from '@proton/shared/lib/mail/constants';
import { MailFeatureFlag } from '@proton/unleash/Flags';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';

import { useDownload, useDownloadAll } from '../../../../hooks/attachments/useDownload';
import AttachmentItem from './AttachmentItem';
import AttachmentListDriveSaveStatus from './AttachmentListDriveSaveStatus';
import type { AttachmentPreviewControls } from './AttachmentPreview';
import AttachmentPreview from './AttachmentPreview';
import SaveAllToDriveButton from './SaveAllToDriveButton';

const AttachmentList = ({
    attachments,
    pendingUploads = [],
    message,
    primaryAction,
    secondaryAction,
    collapsable,
    onRemoveAttachment,
    onRemoveUpload,
    onSaveToDrive,
    onSaveAllToDrive,
    className,
    outsideKey,
    noPaddingTop = false,
    ...rest
}: Props) => {
    const { handleDownload: download, confirmDownloadModal } = useDownload();
    const { handleDownloadAll: downloadAll, confirmDownloadModal: confirmDownloadAllModal } = useDownloadAll();

    const [showLoader, setShowLoader] = useState(false);

    const [expanded, setExpanded] = useState(!collapsable);
    const [manuallyExpanded, setManuallyExpanded] = useState(false);
    const [verifiedAttachments, setVerifiedAttachments] = useState<SimpleMap<MAIL_VERIFICATION_STATUS>>({});
    // Spotlights usually call the hook's onClose from the action, but this hook lives in the first item
    const [isSaveToDriveSpotlightDismissed, setIsSaveToDriveSpotlightDismissed] = useState(false);

    const previewRef = useRef<AttachmentPreviewControls>(undefined);

    const isNumAttachmentsWithoutEmbedded = useFeature(FeatureCode.NumAttachmentsWithoutEmbedded).feature?.Value;
    const isSaveToDriveEnabled = useFlag(MailFeatureFlag.MailSaveToDrive);
    // Only the reader passes onSaveToDrive, which keeps the save UI out of the composer
    const showDriveSave = isSaveToDriveEnabled && !!onSaveToDrive;

    const { size, sizeLabel, pureAttachments, pureAttachmentsCount, embeddedAttachmentsCount, attachmentsCount } =
        getAttachmentCounts(attachments, message.messageImages);

    useEffect(() => {
        const dontCloseAfterUploadsWhenExpandedManually = manuallyExpanded && pendingUploads.length === 0;

        if (isNumAttachmentsWithoutEmbedded) {
            /*
                Dont close the attachment list when manually expanded AND there are pure attachment left.
                Otherwise, if we still have attachment, but which are not pureAttachment (embedded images), the list will remain open.
                But in reality, the attachment list to display is empty because we do not display embedded images in the list anymore.
            */
            if ((dontCloseAfterUploadsWhenExpandedManually || collapsable === false) && pureAttachmentsCount > 0) {
                return;
            }

            if (pureAttachmentsCount <= 0 && !(pendingUploads.length > 0)) {
                // If attachment length is changing, and we don't have pure attachments anymore, close the attachment list
                setExpanded(false);
                return;
            }
        } else if (dontCloseAfterUploadsWhenExpandedManually || collapsable === false) {
            return;
        }

        setExpanded(pendingUploads.length > 0);
        // eslint-disable-next-line react-hooks/exhaustive-deps -- autofix-eslint-15220A
    }, [pendingUploads, attachments]);

    // We want to show the collapse button while uploading files. When all files are uploaded, we don't want to see it if attachments are embedded images only
    const showCollapseButton = isNumAttachmentsWithoutEmbedded
        ? collapsable && (pureAttachmentsCount > 0 || (pendingUploads?.length ? pendingUploads.length : 0) > 0)
        : collapsable;

    const handleToggleExpand = () => {
        const canToggleExpand = isNumAttachmentsWithoutEmbedded ? collapsable && pureAttachmentsCount > 0 : collapsable;
        if (canToggleExpand) {
            setExpanded(!expanded);
            setManuallyExpanded(!expanded);
        }
    };

    const handleDownload = async (attachment: Attachment) => {
        const verificationStatus = await download(message, attachment, outsideKey);
        setVerifiedAttachments((verifiedAttachments) => {
            return {
                ...verifiedAttachments,
                [attachment.ID || '']: verificationStatus,
            };
        });
    };

    const handlePreview = async (attachment: Attachment) => {
        setIsSaveToDriveSpotlightDismissed(true);
        return previewRef.current?.preview(attachment);
    };

    const handleSaveToDrive = async (attachment: Attachment) => {
        setIsSaveToDriveSpotlightDismissed(true);
        await onSaveToDrive?.(attachment);
    };

    const handleSaveAllToDrive = (attachmentsToSave: Attachment[]) => {
        setIsSaveToDriveSpotlightDismissed(true);
        void onSaveAllToDrive?.(attachmentsToSave);
    };

    const handlePreviewDownload = (attachment: Attachment, verificationStatus: MAIL_VERIFICATION_STATUS) => {
        setVerifiedAttachments((verifiedAttachments) => {
            return {
                ...verifiedAttachments,
                [attachment.ID || '']: verificationStatus,
            };
        });
    };

    const handleDownloadAll = async () => {
        setShowLoader(true);
        try {
            // Download single attachment without a zip file
            if (attachments.length === 1) {
                await handleDownload(attachments[0]);
            } else {
                await downloadAll(message, outsideKey);
            }
        } catch (error: any) {
            // Notification is handled by the hook
            console.log('error', error);
        } finally {
            setShowLoader(false);
        }
    };

    const noop = () => Promise.resolve();

    const actions = {
        [AttachmentAction.Download]: handleDownload,
        [AttachmentAction.Preview]: handlePreview,
        [AttachmentAction.Remove]: onRemoveAttachment || noop,
    };

    const titleButton = collapsable
        ? expanded
            ? c('Action').t`Hide attachment details`
            : c('Action').t`Show attachment details`
        : undefined;
    const TagButton = collapsable ? 'button' : 'div';

    const canShowDownloadAll = isNumAttachmentsWithoutEmbedded ? pureAttachmentsCount > 0 : attachmentsCount > 0;

    const attachmentsToShow = isNumAttachmentsWithoutEmbedded ? pureAttachments : attachments;

    // One attachment has its own button for that
    const showSaveAllToDrive = showDriveSave && !!onSaveAllToDrive && attachmentsToShow.length >= 2;

    const noPadding = noPaddingTop && !expanded;

    const refAttachments = useRef<HTMLDivElement>(null);
    const [hasVerticalScroll] = useHasScroll(refAttachments, [expanded]);

    return (
        <div className={clsx(['flex flex-column relative w-full flex-nowrap mb-2', className])} {...rest}>
            <AttachmentPreview
                ref={previewRef}
                attachments={attachmentsToShow}
                message={message}
                onDownload={handlePreviewDownload}
                outsideKey={outsideKey}
                onSaveToDrive={showDriveSave ? handleSaveToDrive : undefined}
            />
            <div
                className={clsx([
                    'flex flex-row w-full justify-space-between composer-attachment-list-wrapper',
                    !noPadding && 'pb-1',
                    !expanded && 'mb-2',
                ])}
                data-testid="attachment-list:header"
            >
                <TagButton
                    type="button"
                    title={titleButton}
                    tabIndex={-1}
                    className="flex items-center outline-none"
                    onClick={handleToggleExpand}
                >
                    {size !== 0 && (
                        <strong className="mr-2" data-testid="attachment-list:size">
                            {sizeLabel}
                        </strong>
                    )}
                    {pureAttachmentsCount > 0 && (
                        <span className="mr-2 color-weak">
                            <span data-testid="attachment-list:pure-attachment-number">{pureAttachmentsCount}</span>
                            &nbsp;
                            <span>
                                {c('Info').ngettext(msgid`file attached`, `files attached`, pureAttachmentsCount)}
                                {embeddedAttachmentsCount > 0 && ','}
                            </span>
                        </span>
                    )}
                    {embeddedAttachmentsCount > 0 && (
                        <span className="mr-2 color-weak">
                            <span data-testid="attachment-list:embedded-number">{embeddedAttachmentsCount}</span>&nbsp;
                            <span>
                                {c('Info').ngettext(msgid`embedded image`, `embedded images`, embeddedAttachmentsCount)}
                            </span>
                        </span>
                    )}
                    {showCollapseButton && (
                        <span className="link align-baseline text-left mr-2" data-testid="attachment-list:toggle">
                            {expanded ? c('Action').t`Hide` : c('Action').t`Show`}
                        </span>
                    )}
                </TagButton>
                {(showSaveAllToDrive || canShowDownloadAll) && (
                    <div className="shrink-0 flex items-center flex-nowrap">
                        {showSaveAllToDrive && (
                            <SaveAllToDriveButton
                                attachments={attachmentsToShow}
                                onSaveAll={() => handleSaveAllToDrive(attachmentsToShow)}
                            />
                        )}
                        {canShowDownloadAll && (
                            <Tooltip title={c('Action').t`Download all attachments`} originalPlacement="top">
                                <Button
                                    icon
                                    color="weak"
                                    shape="ghost"
                                    onClick={handleDownloadAll}
                                    disabled={!message.messageDocument?.initialized}
                                    className="ml-2"
                                    loading={showLoader}
                                    size="small"
                                    data-testid="attachment-list:download-all"
                                >
                                    <IcArrowDownLine alt={c('Action').t`Download all attachments`} />
                                </Button>
                            </Tooltip>
                        )}
                    </div>
                )}
            </div>
            {expanded && ( // composer-attachments-expand pt-4 pb-2
                <div
                    tabIndex={-1}
                    ref={refAttachments}
                    className={clsx([
                        'message-attachmentList scrollbar-gutter-stable py-2',
                        hasVerticalScroll && 'border-top border-bottom border-weak',
                    ])}
                >
                    {attachmentsToShow.map((attachment, index) => {
                        // Only offer preview for attachments we can actually preview. Everything
                        // else — executables, archives, and SVGs (which we refuse to render for
                        // security) — gets a download action instead of a preview that would only
                        // show "no preview available".
                        const itemPrimaryAction =
                            primaryAction === AttachmentAction.Preview && !canPreviewAttachment(attachment.MIMEType)
                                ? AttachmentAction.Download
                                : primaryAction;
                        return (
                            <AttachmentItem
                                key={attachment.ID}
                                attachment={attachment}
                                attachmentVerified={verifiedAttachments[attachment.ID || '']}
                                primaryAction={itemPrimaryAction}
                                secondaryAction={secondaryAction}
                                onPrimary={actions[itemPrimaryAction]}
                                onSecondary={actions[secondaryAction]}
                                onSaveToDrive={showDriveSave ? handleSaveToDrive : undefined}
                                saveToDriveSpotlight={
                                    showDriveSave && index === 0
                                        ? {
                                              isBodyReady: !!message.messageDocument?.initialized,
                                              isDismissed: isSaveToDriveSpotlightDismissed,
                                          }
                                        : undefined
                                }
                            />
                        );
                    })}
                    {pendingUploads?.map((pendingUpload) => (
                        <AttachmentItem
                            key={`${pendingUpload.file.name}-${isDummyAttachmentUpload(pendingUpload) ? 'dummy' : 'real'}`}
                            pendingUpload={pendingUpload}
                            primaryAction={primaryAction}
                            secondaryAction={AttachmentAction.Remove}
                            onPrimary={noop}
                            onSecondary={onRemoveUpload || noop}
                        />
                    ))}
                </div>
            )}
            {showDriveSave && <AttachmentListDriveSaveStatus attachments={attachmentsToShow} />}
            {confirmDownloadModal}
            {confirmDownloadAllModal}
        </div>
    );
};

export default AttachmentList;
