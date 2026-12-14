import { useEffect, useId, useMemo, useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { CircleLoader } from '@proton/atoms/CircleLoader/CircleLoader';
import { IcCross } from '@proton/icons/icons/IcCross';
import { IcExclamationCircle } from '@proton/icons/icons/IcExclamationCircle';
import { IcFile } from '@proton/icons/icons/IcFile';
import { IcPlay } from '@proton/icons/icons/IcPlay';
import { DRIVE_APP_NAME } from '@proton/shared/lib/constants';
import { splitExtension } from '@proton/shared/lib/helpers/file';
import humanSize from '@proton/shared/lib/helpers/humanSize';
import clsx from '@proton/utils/clsx';

import { CHAT_ATTACHMENT_MAX_SIZE } from '../../constants';
import type { ChatAttachmentUploadError, ChatAttachmentUploadState } from '../../utils/chatAttachments/uploadStore';
import { getInlineKind } from '../../utils/media/sniffMediaType';

const FRAME_CLASS_NAME = 'composer-attachment-frame block w-custom h-custom object-cover';
const FRAME_STYLE = { '--w-custom': '4rem', '--h-custom': '4rem' };

const useObjectUrl = (file: File) => {
    const url = useMemo(() => URL.createObjectURL(file), [file]);

    useEffect(() => () => URL.revokeObjectURL(url), [url]);

    return url;
};

const ImagePreview = ({ file }: { file: File }) => (
    <img src={useObjectUrl(file)} alt={file.name} className={FRAME_CLASS_NAME} style={FRAME_STYLE} />
);

const DocumentPreview = ({ file }: { file: File }) => {
    const extension = splitExtension(file.name)[1].toUpperCase();

    return (
        <div
            className="composer-attachment-frame flex flex-nowrap items-center gap-3 p-3 rounded-xl bg-weak w-custom"
            style={{ '--w-custom': '15rem' }}
        >
            <IcFile size={6} className="shrink-0 color-weak" />
            <div className="flex flex-column flex-nowrap min-w-0">
                <span className="text-semibold text-ellipsis color-norm" title={file.name}>
                    {file.name}
                </span>
                {extension && <span className="text-sm color-weak">{extension}</span>}
            </div>
        </div>
    );
};

const VideoPreview = ({ file }: { file: File }) => {
    const url = useObjectUrl(file);
    // Keyed by file: a new file replacing a failed one in the same composer reuses this component.
    const [failedFile, setFailedFile] = useState<File>();

    if (failedFile === file) {
        return <DocumentPreview file={file} />;
    }

    return (
        <div role="img" aria-label={file.name} className="relative">
            <video
                src={url}
                muted
                preload="metadata"
                className={FRAME_CLASS_NAME}
                style={FRAME_STYLE}
                onError={() => setFailedFile(file)}
            />
            <span className="absolute inset-0 flex items-center justify-center">
                <span
                    className="rounded-full flex items-center justify-center w-custom h-custom"
                    style={{ '--w-custom': '1.5rem', '--h-custom': '1.5rem', backgroundColor: 'var(--backdrop-norm)' }}
                >
                    <IcPlay size={3} />
                </span>
            </span>
        </div>
    );
};

const getPreview = (file: File) => {
    if (file.type.startsWith('image/')) {
        return <ImagePreview file={file} />;
    }

    return getInlineKind(file.type) === 'video' ? <VideoPreview file={file} /> : <DocumentPreview file={file} />;
};

interface ComposerAttachmentProps {
    state: Extract<ChatAttachmentUploadState, { status: 'uploading' | 'uploaded' | 'failed' }>;
    onRemove: () => void;
}

export const ComposerAttachment = ({ state, onRemove }: ComposerAttachmentProps) => {
    const { file } = state;
    const uploadingDescriptionId = useId();
    const isUploading = state.status === 'uploading';

    return (
        <div className="composer-attachment group-hover-opacity-container relative self-start">
            {getPreview(file)}
            <button
                type="button"
                className="composer-attachment-action"
                onClick={onRemove}
                aria-label={isUploading ? c('Action').t`Cancel upload` : c('Action').t`Remove attachment`}
                aria-describedby={isUploading ? uploadingDescriptionId : undefined}
            >
                {isUploading && (
                    <span className="composer-attachment-badge composer-attachment-badge--loading">
                        <CircleLoader aria-hidden="true" srLabelHidden />
                    </span>
                )}
                {state.status === 'failed' && (
                    <span className="composer-attachment-badge composer-attachment-badge--error">
                        <IcExclamationCircle size={3} />
                    </span>
                )}
                <span className="composer-attachment-badge composer-attachment-badge--remove mouse:group-hover:opacity-100">
                    <IcCross size={3} />
                </span>
            </button>
            {isUploading && (
                <span id={uploadingDescriptionId} hidden>
                    {c('Label').t`Uploading ${file.name}`}
                </span>
            )}
        </div>
    );
};

type ComposerAttachmentErrorKind = ChatAttachmentUploadError | 'tooBig';

const ERROR_TEXT: Record<ComposerAttachmentErrorKind, () => string> = {
    uploadFailed: () => c('Error').t`Couldn’t upload the file.`,
    notEnoughStorage: () => c('Error').t`Not enough storage in your ${DRIVE_APP_NAME}.`,
    tooBig: () => {
        const maxSize = humanSize({ bytes: CHAT_ATTACHMENT_MAX_SIZE, fraction: 0 });
        return c('Error').t`This file is too big. Files can be up to ${maxSize}.`;
    },
    rateLimited: () => c('Error').t`You’re sending files too fast. Wait a moment and try again.`,
};

const RETRYABLE_ERRORS: ReadonlySet<ComposerAttachmentErrorKind> = new Set(['uploadFailed', 'rateLimited']);

export const getComposerAttachmentErrorText = (error: ComposerAttachmentErrorKind) => ERROR_TEXT[error]();

interface ComposerAttachmentErrorProps {
    error: ComposerAttachmentErrorKind;
    onRetry?: () => void;
    className?: string;
}

/** Not a live region: `useChatAttachmentUpload` announces the error when it happens, so a role would read it twice. */
export const ComposerAttachmentError = ({ error, onRetry, className }: ComposerAttachmentErrorProps) => (
    <div className={clsx('flex flex-nowrap items-center gap-2 w-full', className)}>
        <div className="flex flex-nowrap items-center gap-2 flex-1 min-w-0 text-sm color-danger">
            <IcExclamationCircle size={4} className="shrink-0" />
            <span>{getComposerAttachmentErrorText(error)}</span>
        </div>
        {RETRYABLE_ERRORS.has(error) && (
            <Button className="ghost rounded-full shrink-0" size="small" onClick={onRetry}>
                {c('Action').t`Retry`}
            </Button>
        )}
    </div>
);
