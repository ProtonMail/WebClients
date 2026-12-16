import { DashboardGrid, DashboardGridSectionHeader } from '@proton/atoms/DashboardGrid/DashboardGrid';
import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import clsx from '@proton/utils/clsx';

import SettingsPageTitle from '../account/SettingsPageTitle';
import SettingsParagraph from '../account/SettingsParagraph';
import SettingsSection from '../account/SettingsSection';
import SettingsSectionTitle from '../account/SettingsSectionTitle';
import PrivateMainArea from './PrivateMainArea';
import {
    SETTINGS_CARD_MAIN_AREA_CLASS,
    SETTINGS_CARD_MAIN_AREA_CLASS_NGC,
    SETTINGS_CARD_WRAPPER_CLASS,
} from './constants';
import { SettingsCardMaxWidth, SettingsLayoutVariant } from './interface';

interface Props {
    /** Match the layout of the page being loaded */
    variant?: SettingsLayoutVariant;
}

const PrivateMainAreaLoading = ({ variant = SettingsLayoutVariant.Default }: Props) => {
    const isNgc = useIsNgc();
    if (variant === SettingsLayoutVariant.Card) {
        return (
            <PrivateMainArea className={isNgc ? SETTINGS_CARD_MAIN_AREA_CLASS_NGC : SETTINGS_CARD_MAIN_AREA_CLASS}>
                <div
                    className={clsx(SETTINGS_CARD_WRAPPER_CLASS, 'container-section-sticky')}
                    style={{ '--max-w-custom': SettingsCardMaxWidth.Narrow }}
                >
                    <SettingsPageTitle className="text-5xl mb-5">
                        <SkeletonLoader width="30%" />
                    </SettingsPageTitle>
                    <DashboardGrid as="div">
                        <DashboardGridSectionHeader title={<SkeletonLoader width="10rem" index={1} />} />
                        <SkeletonLoader className="block" width="100%" height="5rem" index={2} rounded="xl" />
                    </DashboardGrid>
                </div>
            </PrivateMainArea>
        );
    }

    return (
        <PrivateMainArea>
            <div className="container-section-sticky">
                <SettingsPageTitle className="my-14 settings-loading-page-title" />
                <section className="container-section-sticky-section">
                    <SettingsSectionTitle className="settings-loading-section-title" />
                    <SettingsSection>
                        <SettingsParagraph className="mb-4">
                            <span className="block settings-loading-paragraph-line" />
                            <span className="block settings-loading-paragraph-line" />
                            <span className="block settings-loading-paragraph-line" />
                        </SettingsParagraph>
                    </SettingsSection>
                </section>
            </div>
        </PrivateMainArea>
    );
};
export default PrivateMainAreaLoading;
