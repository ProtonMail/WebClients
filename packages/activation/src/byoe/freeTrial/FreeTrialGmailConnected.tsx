import { c } from 'ttag';

import humanSize from '@proton/shared/lib/helpers/humanSize';

interface Props {
    /** Size of the connected Gmail mailbox, when it is known. */
    mailboxSizeBytes?: number;
}

/** Status line at the top of the notes of the gradient panel. */
export const FreeTrialGmailConnected = ({ mailboxSizeBytes }: Props) => {
    const mailboxSize =
        mailboxSizeBytes !== undefined ? humanSize({ bytes: mailboxSizeBytes, fraction: 1 }) : undefined;

    return (
        <div className="flex flex-column gap-1">
            <div className="flex flex-nowrap items-center gap-2">
                <span
                    className="bg-success w-custom h-custom rounded-full"
                    style={{ '--w-custom': '0.625rem', '--h-custom': '0.625rem' }}
                />
                <span className="text-semibold">{c('Info').t`Gmail connected`}</span>
            </div>
            <span className="color-weak text-sm">{c('Info').t`Importing in the background.`}</span>
            {mailboxSize && (
                <span className="color-weak text-sm" data-testid="FreeTrialGmailConnected:size">
                    {c('Info').t`Your Gmail mailbox: ${mailboxSize}`}
                </span>
            )}
        </div>
    );
};
