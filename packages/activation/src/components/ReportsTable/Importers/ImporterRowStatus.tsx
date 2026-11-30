import { c } from 'ttag';

import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import { IcExclamationCircleFilled } from '@proton/icons/icons/IcExclamationCircleFilled';
import { IcInfoCircle } from '@proton/icons/icons/IcInfoCircle';
import { BRAND_NAME, DRIVE_APP_NAME, MAIL_APP_NAME } from '@proton/shared/lib/constants';

import { ApiImporterError, ApiImporterState } from '../../../api/api.interface';
import { ImportType } from '../../../interface';
import { getImporterString } from '../Reports/reportStrings';

interface Props {
    state: ApiImporterState | undefined;
    errorCode: ApiImporterError | undefined;
    product: ImportType;
}

const getDrivePausedReason = (errorCode: ApiImporterError | undefined) => {
    switch (errorCode) {
        case ApiImporterError.ERROR_CODE_IMAP_CONNECTION:
            return { title: c('Tooltip').t`Account is disconnected`, testId: 'IMAP_Error' };
        case ApiImporterError.ERROR_CODE_QUOTA_LIMIT:
            return {
                title: c('Tooltip').t`Your ${DRIVE_APP_NAME} storage is full. Upgrade to finish your import.`,
                testId: 'quota_Error',
            };
        case ApiImporterError.ERROR_CODE_QUOTA_SAFETY_MARGIN:
            return {
                title: c('Tooltip')
                    .t`Paused to leave room for new emails. Your storage is almost full. You can resume it anyway.`,
                testId: 'quota_margin_Error',
            };
        default:
            return { title: c('Tooltip').t`Resume or cancel your import`, testId: 'paused' };
    }
};

const ImporterRowStatus = ({ state, errorCode, product }: Props) => {
    // A paused Drive import needs the user to act, with the reason on the icon
    if (state === ApiImporterState.PAUSED && product === ImportType.DRIVE) {
        const reason = getDrivePausedReason(errorCode);
        return (
            <div className="inline-flex gap-1 color-danger items-center">
                <Tooltip title={reason.title} data-testid={`ImporterRowStatus:${reason.testId}`}>
                    <IcExclamationCircleFilled className="shrink-0" />
                </Tooltip>
                <span>{getImporterString(state)}</span>
            </div>
        );
    }

    if (state === ApiImporterState.PAUSED) {
        return (
            <div className="inline-flex gap-2 color-weak items-center">
                <span>{getImporterString(state)}</span>
                {errorCode === ApiImporterError.ERROR_CODE_IMAP_CONNECTION && (
                    <Tooltip title={c('Tooltip').t`Account is disconnected`} data-testid="ImporterRowStatus:IMAP_Error">
                        <IcInfoCircle />
                    </Tooltip>
                )}
                {errorCode === ApiImporterError.ERROR_CODE_QUOTA_LIMIT && (
                    <Tooltip
                        title={c('Tooltip').t`Your ${MAIL_APP_NAME} inbox is almost full`}
                        data-testid="ImporterRowStatus:quota_Error"
                    >
                        <IcInfoCircle />
                    </Tooltip>
                )}
            </div>
        );
    }

    if (state === ApiImporterState.CANCELED) {
        return <span className="color-weak">{getImporterString(state)}</span>;
    }

    if (state === ApiImporterState.DELAYED) {
        return (
            <div className="inline-flex gap-2 color-weak items-center">
                <span>{getImporterString(state)}</span>
                <Tooltip
                    title={c('Tooltip')
                        .t`Your external account may have reached its 24-hour bandwidth limit. ${BRAND_NAME} will try to resume the import as soon as possible.`}
                >
                    <IcInfoCircle />
                </Tooltip>
            </div>
        );
    }

    // Any other state is displayed as in progress
    return <span className="color-weak">{getImporterString(ApiImporterState.RUNNING)}</span>;
};

export default ImporterRowStatus;
