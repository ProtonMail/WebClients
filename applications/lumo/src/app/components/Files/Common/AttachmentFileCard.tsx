import { useEffect, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { ProgressRing } from '@proton/charts/ProgressRing';
import { getFileIcon } from '@proton/file-icons/getFileIcon';

import { setNativeComposerVisibility } from '../../../remote/nativeComposerBridgeHelpers';
import { attachmentDataCache } from '../../../services/attachmentDataCache';
import type { Attachment } from '../../../types';
import { mimeToHuman } from '../../../util/filetypes';
import { isPastedContentAttachment } from '../../../util/pastedContentHelper';
import { LumoIcon } from '../../LumoIcon/LumoIcon';

import './AttachmentFileCard.scss';

// Constants
const CARD_WIDTH = '9rem';
const CARD_HEIGHT = '6.5rem';
const PREVIEW_CHARACTERS = 150;

interface AttachmentFileCardProps {
    attachment: Attachment;
    removalDisabled?: boolean;
    onRemove?: () => void;
    onView?: (attachment: Attachment) => void;
    className?: string;
    readonly?: boolean;
    restoring?: boolean;
}

const createPreviewUrl = (imagePreview: Uint8Array<ArrayBuffer> | undefined): string | null => {
    if (!imagePreview || !(imagePreview instanceof Uint8Array)) {
        return null;
    }
    try {
        const blob = new Blob([imagePreview], { type: 'image/jpg' });
        return URL.createObjectURL(blob);
    } catch (e) {
        console.error('Failed to create preview URL:', e);
        return null;
    }
};

interface FilePreviewProps {
    processing?: boolean;
    previewUrl: string | null;
    previewText?: string;
    filename: string;
    mimeTypeIcon: string;
}

const FilePreview = ({ processing, previewUrl, previewText, filename, mimeTypeIcon }: FilePreviewProps) => {
    if (processing) {
        return (
            <div className="file-card-preview flex-1 min-h-0 flex items-center justify-center">
                <ProgressRing progress={75} size={28} />
            </div>
        );
    }

    if (previewUrl) {
        return (
            <div className="file-card-preview flex-1 min-h-0 overflow-hidden">
                <img src={previewUrl} alt={filename} className="w-full h-full object-cover" />
            </div>
        );
    }

    if (previewText) {
        return (
            <div className="file-card-preview file-card-preview--text flex-1 min-h-0 p-3 overflow-hidden lumo-body-small lumo-color-glyph-mid">
                {previewText}
            </div>
        );
    }

    const FileTypeIcon = getFileIcon(mimeTypeIcon);

    return (
        <div className="file-card-preview flex-1 min-h-0 flex items-center justify-center">
            <FileTypeIcon size={10} className="shrink-0" />
        </div>
    );
};

interface RemoveButtonProps {
    disabled?: boolean;
    processing?: boolean;
    onRemove: () => void;
}

const RemoveButton = ({ processing, onRemove, disabled }: RemoveButtonProps) => {
    const handleClick = (e: React.MouseEvent) => {
        e.stopPropagation();
        onRemove();
    };

    if (processing) {
        return (
            <Tooltip title={c('collider_2025:Info').t`Processing file...`}>
                <span className="file-card-dismiss-button p-0.5 file-card-progress border radius-full lumo-bg-panel-elevated">
                    <ProgressRing progress={75} size={15} />
                </span>
            </Tooltip>
        );
    }

    return (
        <Tooltip title={c('collider_2025:Action').t`Remove file`}>
            <Button
                icon
                onClick={handleClick}
                size="small"
                className="file-card-dismiss-button text-center"
                disabled={disabled}
                data-testid="remove-button"
            >
                <LumoIcon name="X" size={16} />
            </Button>
        </Tooltip>
    );
};

interface FileInfoProps {
    filename: string;
    prettyType: string;
    processing?: boolean;
    autoRetrieved?: boolean;
    mimeTypeIcon: string;
}

const FileInfo = ({ filename, prettyType, processing, autoRetrieved, mimeTypeIcon }: FileInfoProps) => {
    const FileTypeIcon = getFileIcon(mimeTypeIcon);

    return (
        <div className="file-card-info">
            <FileTypeIcon size={6} className="shrink-0 file-card-info-icon" />
            <div className="file-card-info-text gap-0">
                <p className="m-0 text-ellipsis file-title lumo-label-small" title={filename}>
                    {filename}
                </p>
                <p className="file-subtitle m-0 lumo-body-small text-ellipsis lumo-color-glyph-mid" title={prettyType}>
                    {processing ? c('collider_2025:Info').t`Processing...` : prettyType}
                </p>
                {autoRetrieved && (
                    <span className="flex items-center gap-1 mt-0.5 lumo-label-medium lumo-color-glyph-brand-text">
                        <LumoIcon name="WandSparkles" width={12} height={12} />
                        {c('collider_2025:Info').t`Auto-retrieved`}
                    </span>
                )}
            </div>
        </div>
    );
};

interface ErrorDisplayProps {
    errorMessage?: string;
}

const ErrorDisplay = ({ errorMessage }: ErrorDisplayProps) => (
    <span className="flex flex-row flex-nowrap gap-2 mt-1 items-start">
        <LumoIcon name="TriangleExclamationPoint" size={16} className="shrink-0 mt-0.5 lumo-color-signal-danger" />
        <p className="m-0 lumo-body-small lumo-color-signal-danger">
            {errorMessage || c('collider_2025: Info').t`Error processing attachment`}
        </p>
    </span>
);

export const AttachmentFileCard = ({
    attachment,
    onRemove,
    onView,
    className,
    removalDisabled,
    readonly = false,
    restoring = false,
}: AttachmentFileCardProps) => {
    const { error, processing, filename, errorMessage } = attachment;
    const [previewUrl, setPreviewUrl] = useState<string | null>(null);
    const mimeTypeIcon = attachment.mimeType ?? 'unknown';
    const prettyType = mimeToHuman(attachment);
    const hasError = error;

    // Cleanup blob URL on unmount or when it changes
    // Re-run when processing state changes (when image finishes processing, preview becomes available)
    useEffect(() => {
        // Get imagePreview from cache instead of Redux
        const imagePreview = attachmentDataCache.getImagePreview(attachment.id);
        const url = createPreviewUrl(imagePreview);
        setPreviewUrl(url);
        return () => {
            if (url) {
                URL.revokeObjectURL(url);
            }
            setPreviewUrl(null);
        };
    }, [attachment.id, processing, restoring]);

    // Allow clicking for preview even if content isn't processed yet, as long as we have an onView handler
    const canClick = onView && !processing && !restoring;

    const handleCardClick = () => {
        if (canClick && onView) {
            setNativeComposerVisibility(false);
            onView(attachment);
        }
    };

    const isPasted = isPastedContentAttachment(attachment);
    const isImage = !!previewUrl;

    const rawText = attachment.markdown?.trim() ?? '';
    const previewText = !isImage && rawText ? String(rawText).substring(0, PREVIEW_CHARACTERS) : undefined;

    return (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div
            className={clsx(
                'file-card group relative flex flex-column w-custom h-custom border radius-12 lumo-color-glyph-mid lumo-bg-panel transition-all lumo-easing-standard',
                canClick && 'cursor-pointer hover:border-norm hover:bg-weak',
                restoring && 'cursor-default',
                className
            )}
            style={{ '--w-custom': CARD_WIDTH, '--h-custom': CARD_HEIGHT }}
            onClick={canClick ? handleCardClick : undefined}
            aria-busy={restoring || undefined}
        >
            {!readonly && onRemove && (
                <RemoveButton disabled={removalDisabled} processing={processing} onRemove={onRemove} />
            )}

            {restoring ? (
                <div className="file-card-preview flex-1 min-h-0">
                    <SkeletonLoader className="block w-full h-full rounded-none" />
                </div>
            ) : (
                <FilePreview
                    processing={processing}
                    previewUrl={previewUrl}
                    previewText={previewText}
                    filename={filename}
                    mimeTypeIcon={mimeTypeIcon}
                />
            )}

            {isPasted ? (
                <span className="file-card-pasted-badge absolute inline-block px-2 py-1 border radius-4 lumo-label-small lumo-color-glyph lumo-bg-panel">
                    {c('collider_2025:Info').t`PASTED`}
                </span>
            ) : (
                <div className="file-card-footer gap-2 shrink-0 px-3 py-2 overflow-hidden border-top lumo-border lumo-bg-panel">
                    <FileInfo
                        filename={filename}
                        prettyType={prettyType}
                        processing={processing}
                        autoRetrieved={attachment.autoRetrieved}
                        mimeTypeIcon={mimeTypeIcon}
                    />
                </div>
            )}

            {hasError && (
                <div className="px-3 pb-2">
                    <ErrorDisplay errorMessage={errorMessage} />
                </div>
            )}
        </div>
    );
};
