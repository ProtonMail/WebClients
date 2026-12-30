import { c } from 'ttag';

import { DashboardCard, DashboardCardContent, DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
import { DashboardGrid } from '@proton/atoms/DashboardGrid/DashboardGrid';
import LanguageSection, { LanguageTranslationHelp } from '@proton/components/containers/general/LanguageSection';
import { BRAND_NAME } from '@proton/shared/lib/constants';
import { IS_DATE_FORMAT_ENABLED } from '@proton/shared/lib/i18n/dateFnLocale';
import { locales } from '@proton/shared/lib/i18n/locales';

import { SettingsDescription } from '../SettingsDescription';
import { DateFormatSection } from './DateFormatSection';
import { TimeFormatSection } from './TimeFormatSection';
import { WeekStartSection } from './WeekStartSection';

export const LanguageAndTimeSection = () => {
    return (
        <DashboardGrid>
            <SettingsDescription>
                <SettingsDescription.Item>
                    {c('Info').t`Your default language and time for ${BRAND_NAME} services.`}
                </SettingsDescription.Item>
                <SettingsDescription.Item>
                    {c('Info')
                        .t`Changes to your default language and time are reflected on the web. To change the default for mobile apps, go to the settings on your device.`}
                </SettingsDescription.Item>
            </SettingsDescription>

            <DashboardCard>
                <DashboardCardContent>
                    <LanguageSection locales={locales} />
                </DashboardCardContent>
            </DashboardCard>
            <LanguageTranslationHelp />

            <DashboardCard>
                <DashboardCardContent>
                    <TimeFormatSection />
                    <DashboardCardDivider />
                    <WeekStartSection />
                    {IS_DATE_FORMAT_ENABLED && (
                        <>
                            <DashboardCardDivider />
                            <DateFormatSection />
                        </>
                    )}
                </DashboardCardContent>
            </DashboardCard>
        </DashboardGrid>
    );
};
