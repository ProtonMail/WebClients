import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import { IcCross } from '@proton/icons/icons/IcCross';
import { IcPaperClip } from '@proton/icons/icons/IcPaperClip';
import humanSize from '@proton/shared/lib/helpers/humanSize';

import type { ChatAttachmentUploadState } from '../../utils/chatAttachments/uploadStore';

interface ComposerAttachmentProps {
    state: Exclude<ChatAttachmentUploadState, { status: 'idle' | 'sending' }>;
    onRemove: () => void;
    onRetry: () => void;
}

const iconButtonStyle = { '--w-custom': '1.75rem', '--h-custom': '1.75rem' };

export const ComposerAttachment = ({ state, onRemove, onRetry }: ComposerAttachmentProps) => {
    const { file } = state;

    return (
        <div className="chat-attachment-staged flex flex-nowrap items-center gap-2 p-2 rounded-lg border border-weak w-full">
            <IcPaperClip size={4} className="shrink-0 color-weak" />
            <div className="flex flex-column flex-nowrap gap-1 flex-1 min-w-0">
                <div className="flex flex-nowrap items-baseline gap-2 min-w-0 text-sm">
                    <span className="text-ellipsis color-norm" title={file.name}>
                        {file.name}
                    </span>
                    <span className="color-weak text-nowrap shrink-0">{humanSize({ bytes: file.size })}</span>
                </div>
                {state.status === 'uploading' && (
                    <progress
                        className="progress-bar w-full"
                        value={state.progress}
                        max={100}
                        aria-valuenow={state.progress}
                        aria-label={c('Label').t`Uploading ${file.name}`}
                    />
                )}
                {state.status === 'uploaded' && (
                    <span className="text-sm color-weak">{c('Info').t`Ready to send`}</span>
                )}
                {state.status === 'failed' && (
                    <span className="text-sm color-danger" role="alert">
                        {state.error}
                    </span>
                )}
            </div>
            {state.status === 'failed' && (
                <Button className="secondary text-sm shrink-0" size="small" pill onClick={onRetry}>
                    {c('Action').t`Retry`}
                </Button>
            )}
            <Button
                className="ghost rounded-full w-custom h-custom p-0 flex items-center justify-center shrink-0"
                style={iconButtonStyle}
                onClick={onRemove}
                aria-label={
                    state.status === 'uploading' ? c('Action').t`Cancel upload` : c('Action').t`Remove attachment`
                }
            >
                <IcCross size={4} />
            </Button>
        </div>
    );
};
