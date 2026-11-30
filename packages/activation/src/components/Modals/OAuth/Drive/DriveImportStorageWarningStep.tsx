import { c } from 'ttag';

import { useImportStorageUpgrade } from '../../../../hooks/useImportStorageUpgrade';
import { resetOauthDraft } from '../../../../logic/draft/oauthDraft/oauthDraft.actions';
import { useEasySwitchDispatch } from '../../../../logic/store';
import { EasySwitchStepModal } from '../../EasySwitchStepModal/EasySwitchStepModal';
import { TransferDestinationErrorIllustration } from './illustrations/TransferDestinationErrorIllustration';

export const DriveImportStorageWarningStep = () => {
    const dispatch = useEasySwitchDispatch();
    const upgrade = useImportStorageUpgrade();

    const handleIgnore = () => {
        dispatch(resetOauthDraft());
    };

    const handleUpgrade = () => {
        dispatch(resetOauthDraft());
        upgrade();
    };

    return (
        <EasySwitchStepModal
            onClose={handleIgnore}
            media={<TransferDestinationErrorIllustration />}
            secondaryAction={{ label: c('Action').t`Maybe later`, onClick: handleIgnore }}
            primaryAction={{ label: c('Action').t`Upgrade`, onClick: handleUpgrade }}
            title={c('Title').t`More storage needed to finish your import`}
        >
            <p className="color-weak m-0">{c('Info')
                .t`Your import has started, but it will pause when your storage is full. Upgrade now to bring all your files over.`}</p>
        </EasySwitchStepModal>
    );
};
