import React from 'react';

import { countAttachmentToken, getFileSizeLevel } from '../../llm/utils';
import { useLumoSelector } from '../../redux/hooks';
import { selectAttachmentById } from '../../redux/selectors';
import type { Attachment } from '../../types';
import { isFileTypeSupported, mimeToHuman } from '../../util/filetypes';

// Shared hook for file item data
export const useFileItemData = (file: any, attachment?: Attachment) => {
    // Find attachment from store, or use provided attachment
    const attachmentFromStore = useLumoSelector(selectAttachmentById(file.id));
    const fullAttachment = attachmentFromStore || attachment;

    const hasContent = fullAttachment?.markdown && fullAttachment.markdown.trim() !== '';
    const mimeTypeIcon = file.mimeType ?? fullAttachment?.mimeType ?? 'unknown';
    const prettyType = mimeToHuman(file);

    // Memoize expensive token calculations
    const { tokenSize, sizeLevel } = React.useMemo(() => {
        if (!fullAttachment || fullAttachment.processing) {
            return { tokenSize: 0, sizeLevel: 'small' as const };
        }
        const tokens = fullAttachment.tokenCount ?? countAttachmentToken(fullAttachment);
        return {
            tokenSize: tokens,
            sizeLevel: getFileSizeLevel(tokens),
        };
    }, [fullAttachment?.markdown, fullAttachment?.processing, fullAttachment?.tokenCount]);

    // Define preview token limit (150k tokens)
    const PREVIEW_TOKEN_LIMIT = 150000;
    const isTooLargeForPreview = tokenSize > PREVIEW_TOKEN_LIMIT;

    const canLoadContent =
        file.messageId &&
        fullAttachment?.markdown === undefined &&
        !fullAttachment?.data &&
        isFileTypeSupported(file.filename, mimeTypeIcon);
    const canView = (hasContent || canLoadContent) && !file.processing && !file.error && !isTooLargeForPreview;

    return {
        fullAttachment,
        hasContent,
        canView: Boolean(canView),
        mimeTypeIcon,
        prettyType,
        tokenSize,
        sizeLevel,
        isTooLargeForPreview,
    };
};

/**
 * Format file size in bytes to human readable format
 * @param bytes - Size in bytes
 * @returns Formatted string like "1.2 KB", "5.7 MB", etc.
 */
export const formatFileSize = (bytes: number): string => {
    if (bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return `${parseFloat((bytes / Math.pow(k, i)).toFixed(1))} ${sizes[i]}`;
};
