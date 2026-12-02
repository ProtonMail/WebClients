import type { ReactNode } from 'react';

import { c } from 'ttag';

import { InlineLinkButton } from '@proton/atoms/InlineLinkButton/InlineLinkButton';
import { Progress } from '@proton/atoms/Progress/Progress';
import useAppLink from '@proton/components/components/link/useAppLink';
import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import { IcLockCheckFilled } from '@proton/icons/icons/IcLockCheckFilled';
import { IcLockFilled } from '@proton/icons/icons/IcLockFilled';
import { APPS, DRIVE_SHORT_APP_NAME } from '@proton/shared/lib/constants';
import { formatIntlPercent } from '@proton/shared/lib/i18n/formatIntlPercent';
import type { Attachment } from '@proton/shared/lib/interfaces/mail/Message';
import clamp from '@proton/utils/clamp';
import clsx from '@proton/utils/clsx';

import { useAttachmentDriveSaveStates } from '../../../../hooks/attachments/useAttachmentDriveSaveStates';

/** Undefined while busy. Rounded down, so 100% only shows once the save is done. */
export const getShownPercentage = (percentage?: number): number | undefined => {
    if (percentage === undefined || !Number.isFinite(percentage)) {
        return undefined;
    }
    return Math.floor(clamp(percentage, 0, 100));
};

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
}

const AttachmentDriveSaveRow = ({ attachment }: Props) => {
    const { states, retry } = useAttachmentDriveSaveStates();
    const appLink = useAppLink();
    const state = states[attachment.ID || ''];

    if (!state) {
        return null;
    }

    switch (state.status) {
        case 'saving': {
            const percentage = getShownPercentage(state.percentage);
            const busy = percentage === undefined;

            return (
                <Row icon={<IcLockFilled className="color-weak" alt={c('Info').t`Encrypted`} />}>
                    {/* Remount on leaving busy, so the fill doesn't animate down from 100% */}
                    <Progress
                        key={busy ? 'busy' : 'percentage'}
                        className={clsx(
                            'message-attachmentDriveSaveRow-bar flex-1',
                            busy ? 'message-attachmentDriveSaveRow-bar--busy' : 'progress-bar--norm'
                        )}
                        value={busy ? 100 : percentage}
                        max={100}
                        aria-hidden="true"
                        data-testid="attachment-drive-save-row:bar"
                    />
                    <span
                        className="message-attachmentDriveSaveRow-percentage shrink-0 text-end text-semibold text-tabular-nums color-weak"
                        aria-hidden="true"
                    >
                        {busy ? null : formatIntlPercent(percentage)}
                    </span>
                </Row>
            );
        }
        case 'saved':
            return (
                <Row icon={<IcLockCheckFilled className="color-success" />} className="color-weak">
                    <EndText
                        text={c('Info').t`Saved to ${DRIVE_SHORT_APP_NAME}`}
                        linkText={c('Action').t`Open in ${DRIVE_SHORT_APP_NAME}`}
                        onLinkClick={() => appLink('/', APPS.PROTONDRIVE, true)}
                    />
                </Row>
            );
        case 'failed':
            return (
                <Row icon={<IcExclamationCircleFilled />} className="color-danger">
                    <EndText
                        text={c('Info').t`Couldn't save`}
                        linkText={c('Action').t`Try again`}
                        onLinkClick={() => retry(attachment)}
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
