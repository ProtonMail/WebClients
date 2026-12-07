import { c } from 'ttag';

import { useApi } from '@proton/app-context/useApi';
import { ButtonLike } from '@proton/atoms/Button/ButtonLike';
import SettingsLink from '@proton/components/components/link/SettingsLink';
import { TelemetryDriveWebFeature, TelemetryMeasurementGroups } from '@proton/shared/lib/api/telemetry';
import { APPS } from '@proton/shared/lib/constants';
import { sendTelemetryReport } from '@proton/shared/lib/helpers/metrics';

import { type EASY_SWITCH_SOURCES, ImportProvider, ImportType } from '../../../../interface';
import { useDriveSdk } from '../../../../logic/driveContext';
import EasySwitchOauthImportButton from '../../../OAuthImportButton/EasySwitchOAuthImportButton';
import type { DriveKnowledgeBaseProvider } from './DriveKnowledgeBaseImportButtons';
import { DriveKnowledgeBaseImportButtons } from './DriveKnowledgeBaseImportButtons';

const SETTINGS_ACTIONS: Record<DriveKnowledgeBaseProvider, string> = {
    dropbox: 'easySwitchDropboxSettingsClicked',
    onedrive: 'easySwitchOneDriveSettingsClicked',
};

interface Props {
    source: EASY_SWITCH_SOURCES;
}

/** Drive-only entry point: skips the provider/product selector since Drive only imports Google Drive files. */
const DriveConnectEntry = ({ source }: Props) => {
    const drive = useDriveSdk();
    const api = useApi();

    const countClick = (action: string) => {
        void sendTelemetryReport({
            api,
            measurementGroup: TelemetryMeasurementGroups.driveWebActions,
            event: TelemetryDriveWebFeature.actions,
            values: { count: 1 },
            dimensions: { name: action },
            delay: false,
        });
    };

    return (
        <>
            <div className="flex flex-nowrap gap-2">
                <EasySwitchOauthImportButton
                    provider={ImportProvider.GOOGLE}
                    products={[ImportType.DRIVE]}
                    source={source}
                    className="mb-2"
                    // Disabled without the SDK client, since the import needs it to move files.
                    disabled={!drive}
                    onClick={() => countClick('easySwitchGoogleSettingsClicked')}
                />
                <DriveKnowledgeBaseImportButtons
                    className="mb-2"
                    onClick={(provider) => countClick(SETTINGS_ACTIONS[provider])}
                />
            </div>
            <ButtonLike as={SettingsLink} shape="underline" color="norm" path="/easy-switch" app={APPS.PROTONMAIL}>
                {c('Link').t`Want to import email, calendar and contacts?`}
            </ButtonLike>
        </>
    );
};

export default DriveConnectEntry;
