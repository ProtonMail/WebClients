import { c } from 'ttag';

import { DashboardCard, DashboardCardContent, DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGrid, DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { IcBug } from '@proton/icons/icons/IcBug';
import { IcChartLine } from '@proton/icons/icons/IcChartLine';
import { BRAND_NAME } from '@proton/shared/lib/constants';

import { SettingsIconRow } from '../account/SettingsIconRow';
import { SettingsToggleRow } from '../account/SettingsToggleRow';
import CrashReportsToggle from './CrashReportsToggle';
import DataCollectionDescription from './DataCollectionDescription';
import TelemetryToggle from './TelemetryToggle';

/** Data collection, on Data and privacy (account and VPN settings) and in the account lite app: a card with both toggles */
const PrivacySection = () => {
    return (
        <DashboardGrid>
            <DashboardGridSectionHeader
                title={c('Title').t`Data collection`}
                subtitle={<DataCollectionDescription />}
            />
            <DashboardCard>
                <DashboardCardContent>
                    <SettingsIconRow icon={<IcChartLine size={6} className="color-weak" />}>
                        <SettingsToggleRow
                            id="telemetry"
                            label={
                                <>
                                    <SettingsToggleRow.Label>{c('Label')
                                        .t`Collect anonymous usage diagnostics`}</SettingsToggleRow.Label>
                                    <SettingsToggleRow.Description>{c('Description')
                                        .t`Share performance data and usage statistics with ${BRAND_NAME}`}</SettingsToggleRow.Description>
                                </>
                            }
                            toggle={<TelemetryToggle id="telemetry" />}
                        />
                    </SettingsIconRow>
                    <DashboardCardDivider />
                    <SettingsIconRow icon={<IcBug size={6} className="color-weak" />}>
                        <SettingsToggleRow
                            id="crashReports"
                            label={
                                <>
                                    <SettingsToggleRow.Label>{c('Label')
                                        .t`Send crash reports`}</SettingsToggleRow.Label>
                                    <SettingsToggleRow.Description>{c('Description')
                                        .t`Share error logs with ${BRAND_NAME}`}</SettingsToggleRow.Description>
                                </>
                            }
                            toggle={<CrashReportsToggle id="crashReports" />}
                        />
                    </SettingsIconRow>
                </DashboardCardContent>
            </DashboardCard>
        </DashboardGrid>
    );
};

export default PrivacySection;
