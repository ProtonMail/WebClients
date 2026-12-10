import { useState } from 'react';

import { c } from 'ttag';

import { Button } from '@proton/atoms/Button/Button';
import useModalState from '@proton/components/components/modalTwo/useModalState';
import Prompt from '@proton/components/components/prompt/Prompt';
import useLoading from '@proton/hooks/useLoading';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import { ApiImporterError, ApiImporterState } from '../../../api/api.interface';
import { useReconnectOAuthImport } from '../../../hooks/useReconnectOAuthImport';
import { useResumeImport } from '../../../hooks/useResumeImport';
import { useTrackImportAction } from '../../../hooks/useTrackImportAction';
import { AuthenticationMethod, EASY_SWITCH_SOURCES, ImportType } from '../../../interface';
import { reconnectImapImport } from '../../../logic/draft/imapDraft/imapDraft.actions';
import { cancelImporter } from '../../../logic/importers/importers.actions';
import type { ActiveImporter, Importer } from '../../../logic/importers/importers.interface';
import { useEasySwitchDispatch } from '../../../logic/store';
import { DriveCancelImportModal } from './DriveCancelImportModal';
import { DriveResumeOverMarginModal } from './DriveResumeOverMarginModal';

interface Props {
    activeImporter: ActiveImporter;
    importer: Importer;
}

const ImporterRowActions = ({ activeImporter, importer }: Props) => {
    const dispatch = useEasySwitchDispatch();
    const { ID, account, sasl, provider } = importer;
    const { product, errorCode, importState } = activeImporter;

    const { reconnectOAuthImport, loadingConfig } = useReconnectOAuthImport(
        EASY_SWITCH_SOURCES.ACCOUNT_WEB_RECONNECT_IMPORT
    );

    const trackEvent = useTrackImportAction({ account, provider, product });
    const resume = useResumeImport(importer, product);
    const [loadingPrimaryAction, withLoadingPrimaryAction] = useLoading();
    const [loadingSecondaryAction, withLoadingSecondaryAction] = useLoading();

    const [cancelModalProps, showCancelModal, renderCancelModal] = useModalState();
    // EasySwitchStepModal is always open while mounted, so mount it only while it's shown
    const [showResumeOverMarginModal, setShowResumeOverMarginModal] = useState(false);

    const isDrive = product === ImportType.DRIVE;

    const handleReconnect = async (importerID: string) => {
        await dispatch(reconnectImapImport(importerID));
    };

    const handleCancel = () => {
        const activeImporterID = activeImporter.localID;
        void withLoadingPrimaryAction(dispatch(cancelImporter({ activeImporterID })));
        void trackEvent('cancel_import');
        showCancelModal(false);
    };

    const isAuthError = errorCode === ApiImporterError.ERROR_CODE_IMAP_CONNECTION;
    // Paused to keep free space for new emails (paid plans only): resuming goes past that margin, so warn first
    const isPausedForSafetyMargin = isDrive && errorCode === ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN;

    const resumeOrReconnect = () => {
        if (isAuthError) {
            const isOAuth = !sasl || sasl === AuthenticationMethod.OAUTH;
            void withLoadingSecondaryAction(isOAuth ? reconnectOAuthImport(importer, product) : handleReconnect(ID));
            void trackEvent('resume_import');
        } else {
            // Tracks the resume itself
            void withLoadingSecondaryAction(resume());
        }
    };

    const handleResumeOrReconnect = () => {
        if (isPausedForSafetyMargin) {
            setShowResumeOverMarginModal(true);
            return;
        }
        resumeOrReconnect();
    };

    return (
        <div className="inline-flex gap-1">
            {importState === ApiImporterState.PAUSED && (
                <Button
                    size="small"
                    onClick={handleResumeOrReconnect}
                    loading={loadingConfig || loadingSecondaryAction}
                    data-testid="ReportsTable:reconnectImporter"
                >
                    {isAuthError ? c('Action').t`Reconnect` : c('Action').t`Resume`}
                </Button>
            )}

            <Button
                size="small"
                onClick={() => showCancelModal(true)}
                loading={loadingPrimaryAction}
                disabled={importState === ApiImporterState.CANCELED}
            >
                {c('Action').t`Cancel`}
            </Button>

            {showResumeOverMarginModal && (
                <DriveResumeOverMarginModal
                    onResume={resumeOrReconnect}
                    onClose={() => setShowResumeOverMarginModal(false)}
                />
            )}

            {renderCancelModal && isDrive && <DriveCancelImportModal {...cancelModalProps} onConfirm={handleCancel} />}

            {renderCancelModal && !isDrive && (
                <Prompt
                    {...cancelModalProps}
                    title={c('Confirm modal title').t`Import is incomplete!`}
                    buttons={[
                        <Button color="danger" onClick={handleCancel}>{c('Action').t`Cancel`}</Button>,
                        <Button
                            color="weak"
                            onClick={() => {
                                showCancelModal(false);
                            }}
                        >{c('Action').t`Continue`}</Button>,
                    ]}
                >
                    {c('Warning')
                        .t`If you cancel this import, you won't be able to resume it. ${BRAND_NAME} saved all progress in your account. Cancel anyway?`}
                </Prompt>
            )}
        </div>
    );
};

export default ImporterRowActions;
