import { c } from 'ttag';

import { MAIL_APP_NAME } from '@proton/shared/lib/constants';

import { useImportStorageUpgrade } from '../../../hooks/useImportStorageUpgrade';
import { EasySwitchStepModal } from '../../Modals/EasySwitchStepModal/EasySwitchStepModal';
import { TransferDestinationErrorIllustration } from '../../Modals/OAuth/Drive/illustrations/TransferDestinationErrorIllustration';

interface Props {
    onResume: () => void;
    onClose: () => void;
}

/**
 * Shown before resuming a Drive import paused to keep free space for new emails (paid plans only).
 * Resuming goes past that margin, so the user can fill their storage and stop receiving email.
 */
export const DriveResumeOverMarginModal = ({ onResume, onClose }: Props) => {
    const upgrade = useImportStorageUpgrade();

    return (
        <EasySwitchStepModal
            onClose={onClose}
            media={<TransferDestinationErrorIllustration />}
            title={c('Title').t`Your mailbox may stop receiving email`}
            secondaryAction={{
                label: c('Action').t`Resume anyway`,
                onClick: () => {
                    onClose();
                    onResume();
                },
            }}
            primaryAction={{
                label: c('Action').t`Upgrade`,
                onClick: () => {
                    onClose();
                    upgrade();
                },
            }}
            data-testid="DriveResumeOverMarginModal"
        >
            <p className="color-weak m-0">{c('Info')
                .t`Resuming uses the space kept free for ${MAIL_APP_NAME}. When your storage is full, new email can’t arrive.`}</p>
        </EasySwitchStepModal>
    );
};
