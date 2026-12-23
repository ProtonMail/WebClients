import { Fragment } from 'react';

import { DashboardCard, DashboardCardContent, DashboardCardDivider } from '@proton/atoms/DashboardCard/DashboardCard';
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
                        <SkeletonLoader width="20rem" className="max-w-full" />
                    </SettingsPageTitle>
                    {/* Sections as SubSettingsSection draws them: a header, then a card of setting rows (2, then 3) */}
                    {[2, 3].map((rows, section) => (
                        <DashboardGrid as="div" key={rows} className="container-section-sticky-section">
                            <DashboardGridSectionHeader
                                title={<SkeletonLoader width="8rem" index={section * 4 + 1} />}
                            />
                            <DashboardCard>
                                <DashboardCardContent>
                                    {Array.from({ length: rows }, (_, row) => {
                                        const index = section * 4 + row + 2;
                                        return (
                                            <Fragment key={row}>
                                                {row > 0 && <DashboardCardDivider />}
                                                <div className="flex flex-nowrap items-center gap-4">
                                                    <div className="flex-1 flex flex-column gap-2">
                                                        <SkeletonLoader width="30%" height="1rem" index={index} />
                                                        <SkeletonLoader width="70%" height="0.875rem" index={index} />
                                                    </div>
                                                    <SkeletonLoader
                                                        width="2.5rem"
                                                        height="1.5rem"
                                                        index={index}
                                                        rounded="xl"
                                                        className="shrink-0"
                                                    />
                                                </div>
                                            </Fragment>
                                        );
                                    })}
                                </DashboardCardContent>
                            </DashboardCard>
                        </DashboardGrid>
                    ))}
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
