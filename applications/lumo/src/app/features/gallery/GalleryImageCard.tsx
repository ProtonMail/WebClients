import { useCallback, useMemo, useState } from 'react';

import { clsx } from 'clsx';
import { c } from 'ttag';

import { useNotifications } from '@proton/app-context/useNotifications';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { dateLocale } from '@proton/shared/lib/i18n';

import { useFileHandling } from '../../components/Composer/hooks/useFileHandling';
import { LumoIcon } from '../../components/LumoIcon/LumoIcon';
import type { DrawingMode } from '../../features/drawingcanvas/types';
import { ImagePreviewOverlay } from '../../features/imageActions/ImagePreviewOverlay';
import { useLazyAttachment } from '../../hooks/useLazyAttachment';
import { useLumoNavigate } from '../../hooks/useLumoNavigate';
import { attachmentDataCache } from '../../services/attachmentDataCache';
import type { AttachmentId } from '../../types';
import { resolveImageFile } from '../../util/imageFormat';
import { triggerFileDownload } from '../../util/triggerFileDownload';

interface GalleryImageCardProps {
    attachmentId: AttachmentId;
    createdAt: Date;
    onExport?: (imageData: string, mode: DrawingMode, description: string) => void;
    /** Bypasses Redux/attachment loading — for testing/dev use only. */
    imageSrcOverride?: string;
}

export const GalleryImageCard = ({ attachmentId, createdAt, onExport, imageSrcOverride }: GalleryImageCardProps) => {
    const { data: attachment, isLoading } = useLazyAttachment(imageSrcOverride ? undefined : attachmentId);
    const [overlayOpen, setOverlayOpen] = useState(false);
    const [overlayDefaultMode, setOverlayDefaultMode] = useState<'preview' | 'edit'>('preview');
    const [hovered, setHovered] = useState(false);
    // Generated images have no stored size: reserve a square until the image loads, so the card
    // takes real space in the masonry and lazy loading still applies.
    const [imageLoaded, setImageLoaded] = useState(false);
    const navigate = useLumoNavigate();
    const { createNotification } = useNotifications();
    const { handleFilesSelected } = useFileHandling({ messageChain: [] });

    const imageDataUrl = useMemo(() => {
        if (imageSrcOverride) return imageSrcOverride;
        if (!attachment) return null;
        const imageData = attachment.data || attachmentDataCache.getData(attachment.id);
        if (!imageData) return null;
        // Gallery entries are seeded as PNG before their bytes load: trust the bytes.
        const { mimeType } = resolveImageFile(imageData, attachment.filename, attachment.mimeType || 'image/png');
        const blob = new Blob([imageData], { type: mimeType });
        return URL.createObjectURL(blob);
    }, [imageSrcOverride, attachmentId, attachment, attachment?.data, attachment?.id, attachment?.mimeType, isLoading]);

    const openOverlay = useCallback((mode: 'preview' | 'edit' = 'preview') => {
        setOverlayDefaultMode(mode);
        setOverlayOpen(true);
    }, []);

    const handleDownload = useCallback(
        async (e?: React.MouseEvent) => {
            e?.stopPropagation();
            if (!imageDataUrl) return;
            try {
                const imageData = attachment && (attachment.data || attachmentDataCache.getData(attachment.id));
                const { filename } = resolveImageFile(
                    imageData,
                    attachment?.filename || `generated-image-${attachmentId}.png`
                );
                await triggerFileDownload(imageDataUrl, filename, 'image');
            } catch {
                createNotification({ type: 'error', text: c('Error').t`Failed to download image. Please try again.` });
            }
        },
        [imageDataUrl, attachment, attachmentId, createNotification]
    );

    const handleChangeStyle = useCallback(
        async (prompt: string) => {
            if (imageDataUrl) {
                try {
                    const resp = await fetch(imageDataUrl);
                    const blob = await resp.blob();
                    const file = new File([blob], attachment?.filename || 'image.png', { type: blob.type });
                    handleFilesSelected([file]);
                } catch {
                    // proceed without attachment
                }
            }
            navigate(`/?prefill=${encodeURIComponent(prompt)}`);
        },
        [imageDataUrl, attachment, handleFilesSelected, navigate]
    );

    const formattedDate = createdAt.toLocaleDateString(dateLocale.code, {
        month: 'short',
        day: 'numeric',
        year: createdAt.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
    });

    if (isLoading || !imageDataUrl) {
        return (
            <div className="gallery-card gallery-card--loading border lumo-bg-control-fill-mid">
                <CircleLoader size="medium" />
            </div>
        );
    }

    return (
        <>
            {/* Thumbnail */}
            <button
                type="button"
                className="gallery-card border lumo-bg-control-fill-mid"
                onClick={() => openOverlay('preview')}
                onMouseEnter={() => setHovered(true)}
                onMouseLeave={() => setHovered(false)}
                aria-label={
                    // translator: Accessible description of a generated image; formattedDate is its creation date.
                    c('collider_2025:Label').t`Generated image from ${formattedDate}`
                }
            >
                <img
                    src={imageDataUrl}
                    alt={
                        // translator: Accessible description of a generated image; formattedDate is its creation date.
                        c('collider_2025:Label').t`Generated image from ${formattedDate}`
                    }
                    className={clsx('gallery-card__image', !imageLoaded && 'gallery-card__image--placeholder')}
                    loading="lazy"
                    onLoad={() => setImageLoaded(true)}
                />
                {hovered && (
                    <div className="gallery-card__overlay py-2.5 px-2.5">
                        <span className="gallery-card__date lumo-label-small">{formattedDate}</span>
                        <div className="gallery-card__actions gap-1.5">
                            {onExport && (
                                <button
                                    className="gallery-card__action-btn"
                                    onClick={(e) => {
                                        e.stopPropagation();
                                        openOverlay('edit');
                                    }}
                                    aria-label={c('collider_2025:Action').t`Edit image`}
                                    title={c('collider_2025:Action').t`Edit image`}
                                >
                                    <LumoIcon name="Pen" size={16} />
                                </button>
                            )}
                            <button
                                className="gallery-card__action-btn"
                                onClick={handleDownload}
                                aria-label={c('collider_2025:Action').t`Download image`}
                                title={c('collider_2025:Action').t`Download image`}
                            >
                                <LumoIcon name="ArrowDownToLine" size={16} />
                            </button>
                        </div>
                    </div>
                )}
            </button>

            <ImagePreviewOverlay
                isOpen={overlayOpen}
                defaultMode={overlayDefaultMode}
                imageDataUrl={imageDataUrl}
                filename={attachment?.filename}
                createdAt={createdAt}
                onClose={() => setOverlayOpen(false)}
                onDownload={handleDownload}
                onExport={onExport}
                onChangeStyle={handleChangeStyle}
            />
        </>
    );
};
