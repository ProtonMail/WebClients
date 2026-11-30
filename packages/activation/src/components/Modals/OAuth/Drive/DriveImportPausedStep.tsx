import { c } from 'ttag';

import SettingsLink from '@proton/components/components/link/SettingsLink';
import useSettingsLink from '@proton/components/components/link/useSettingsLink';
import useLoading from '@proton/hooks/useLoading';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import noop from '@proton/utils/noop';

import { ApiImporterError } from '../../../../api/api.interface';
import { useImportStorageUpgrade } from '../../../../hooks/useImportStorageUpgrade';
import { useReconnectOAuthImport } from '../../../../hooks/useReconnectOAuthImport';
import { useResumeImport } from '../../../../hooks/useResumeImport';
import { EASY_SWITCH_SOURCES, ImportType } from '../../../../interface';
import type { Importer } from '../../../../logic/importers/importers.interface';
import { EasySwitchStepModal } from '../../EasySwitchStepModal/EasySwitchStepModal';
import { TransferDestinationErrorIllustration } from './illustrations/TransferDestinationErrorIllustration';
import { TransferSourceErrorIllustration } from './illustrations/TransferSourceErrorIllustration';

interface Props {
    importer: Importer;
    errorCode?: ApiImporterError;
    onClose: () => void;
}

export const DriveImportPausedStep = ({ importer, errorCode, onClose }: Props) => {
    const settingsLink = useSettingsLink();
    const upgrade = useImportStorageUpgrade();
    const { reconnectOAuthImport, loadingConfig } = useReconnectOAuthImport(EASY_SWITCH_SOURCES.DRIVE_WEB_SIDEBAR);
    const [loadingReconnect, withLoadingReconnect] = useLoading();
    const resume = useResumeImport(importer, ImportType.DRIVE);
    const [loadingResume, withLoadingResume] = useLoading();

    const handleUpgrade = () => {
        onClose();
        upgrade();
    };

    const handleReconnect = async () => {
        await withLoadingReconnect(reconnectOAuthImport(importer, ImportType.DRIVE));
        onClose();
    };

    const handleResume = () => {
        // Close as soon as the import is resumed, without waiting for the events refresh. The resume only rejects when
        // its request fails: the API already shows that error, so swallow it and keep the modal open to try again.
        withLoadingResume(resume({ onResumed: onClose })).catch(noop);
    };

    // Canceling an import and resuming it past the storage margin are only available in the Easy Switch settings
    const getSettingsLink = (label: string) => (
        <SettingsLink key="easy-switch-settings" path="/easy-switch" onClick={onClose}>
            {label}
        </SettingsLink>
    );

    const resumeSettingsLink = getSettingsLink(c('Link').t`Resume or cancel your import in settings`);

    if (errorCode === ApiImporterError.ERROR_CODE_IMAP_CONNECTION) {
        return (
            <EasySwitchStepModal
                onClose={onClose}
                media={<TransferSourceErrorIllustration />}
                primaryAction={{
                    label: c('Action').t`Reconnect`,
                    onClick: handleReconnect,
                    disabled: loadingConfig || loadingReconnect,
                }}
                title={c('Title').t`Your import was interrupted`}
            >
                <p className="color-weak m-0">{c('Info')
                    .t`${BRAND_NAME} lost access to your Google Drive. Reconnect to continue the import.`}</p>
                <p className="mt-2 mb-0">{getSettingsLink(c('Link').t`Cancel your import in settings`)}</p>
            </EasySwitchStepModal>
        );
    }

    if (errorCode === ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN) {
        // Paused before storage is full, to keep room for new emails: resuming is allowed without upgrading
        return (
            <EasySwitchStepModal
                onClose={onClose}
                media={<TransferDestinationErrorIllustration />}
                secondaryAction={{ label: c('Action').t`Upgrade`, onClick: handleUpgrade }}
                primaryAction={{
                    label: c('Action').t`Resume in settings`,
                    onClick: () => {
                        onClose();
                        settingsLink('/easy-switch');
                    },
                }}
                title={c('Title').t`Your import is paused to save space`}
            >
                <p className="color-weak m-0">{c('Info')
                    .t`Your storage is almost full, so we paused your import to leave room for new emails. You can resume it anyway in settings, or upgrade to get more storage.`}</p>
            </EasySwitchStepModal>
        );
    }

    if (errorCode === ApiImporterError.ERROR_CODE_QUOTA_LIMIT) {
        return (
            <EasySwitchStepModal
                onClose={onClose}
                media={<TransferDestinationErrorIllustration />}
                secondaryAction={{ label: c('Action').t`Maybe later`, onClick: onClose }}
                primaryAction={{ label: c('Action').t`Upgrade`, onClick: handleUpgrade }}
                title={c('Title').t`More storage needed to finish your import`}
            >
                <p className="color-weak m-0">{c('Info')
                    .t`Your import is paused. Upgrade now to bring the rest of your files over.`}</p>
                <p className="color-weak mt-2 mb-0">
                    {
                        // translator: full sentence "Already upgraded? Resume or cancel your import in settings"
                        c('Info').jt`Already upgraded? ${resumeSettingsLink}`
                    }
                </p>
            </EasySwitchStepModal>
        );
    }

    // Paused without a reason the app knows: say so, and let the user try to resume
    return (
        <EasySwitchStepModal
            onClose={onClose}
            closeDisabled={loadingResume}
            media={<TransferSourceErrorIllustration />}
            secondaryAction={{ label: c('Action').t`Maybe later`, onClick: onClose, disabled: loadingResume }}
            primaryAction={{
                label: c('Action').t`Resume import`,
                onClick: handleResume,
                disabled: loadingResume,
            }}
            title={c('Title').t`Your import is paused`}
        >
            <p className="color-weak m-0">{c('Info')
                .t`Something went wrong and your import stopped. You can try to resume it.`}</p>
            <p className="mt-2 mb-0">{getSettingsLink(c('Link').t`Cancel your import in settings`)}</p>
        </EasySwitchStepModal>
    );
};
