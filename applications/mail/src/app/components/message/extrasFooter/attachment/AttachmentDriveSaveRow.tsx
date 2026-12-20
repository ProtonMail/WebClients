import type { ReactNode } from 'react';

import { c } from 'ttag';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import { IcLockCheckFilled } from '@proton/icons/icons/IcLockCheckFilled';
import { DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import clsx from '@proton/utils/clsx';

import { useAttachmentDriveSaveState } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';

interface RowProps {
    icon: ReactNode;
    className?: string;
    children: ReactNode;
}

const Row = ({ icon, className, children }: RowProps) => {
    return (
        <div
            className={clsx(
                'message-attachmentDriveSaveRow flex flex-nowrap items-center gap-2 mt-1 text-sm',
                className
            )}
            data-testid="attachment-drive-save-row"
        >
            <span className="message-attachmentDriveSaveRow-icon flex shrink-0 justify-center">{icon}</span>
            {children}
        </div>
    );
};

interface EndTextProps {
    text: string;
    linkText: string;
    onLinkClick: () => void;
}

const EndText = ({ text, linkText, onLinkClick }: EndTextProps) => {
    return (
        <span className="flex-1 min-w-0">
            {text}
            <span className="mx-1" aria-hidden="true">
                &middot;
            </span>
            <InlineLinkButton onClick={onLinkClick}>{linkText}</InlineLinkButton>
        </span>
    );
};

interface Props {
    attachment: Attachment;
    onRetry: () => void;
}

const AttachmentDriveSaveRow = ({ attachment, onRetry }: Props) => {
    const state = useAttachmentDriveSaveState(attachment.ID);

    if (!state) {
        return null;
    }

    switch (state.status) {
        // The Save to Drive button shows the save's progress, and opens the saved file once saved
        case 'saving':
            return null;
        case 'saved':
            return (
                <Row icon={<IcLockCheckFilled className="color-success" />} className="color-weak">
                    <span className="flex-1 min-w-0">{c('Info').t`Saved to ${DRIVE_SHORT_APP_NAME}`}</span>
                </Row>
            );
        case 'failed':
            return (
                <Row icon={<IcExclamationCircleFilled />} className="color-danger">
                    <EndText
                        text={c('Info').t`Couldn't save`}
                        linkText={c('Action').t`Try again`}
                        onLinkClick={onRetry}
                    />
                </Row>
            );
        default: {
            const unhandled: never = state;
            return unhandled;
        }
    }
};

export default AttachmentDriveSaveRow;
