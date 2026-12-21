import { c } from 'ttag';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import Header from '@proton/components/components/header/Header';
import PrivateAppContainer from '@proton/components/containers/app/PrivateAppContainer';
import PrivateMainAreaLoading from '@proton/components/containers/layout/PrivateMainAreaLoading';
import SidebarNavSkeleton from '@proton/settings/SidebarNavSkeleton';
import { getAppName } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import { useTheme } from '@proton/theme/ThemeProvider';
import clsx from '@proton/utils/clsx';

// Mirrors the layout of MainContainer, which can't render before the store is ready
const PrivateAppLoaderPage = () => {
    const appName = getAppName(APPS.PROTONACCOUNT);
    const isNgc = useIsNgc();
    // The uplift has no prominent header (PrivateHeader)
    const isProminent = useTheme().information.prominentHeader && !isNgc;

    // The uplift's classes, as Sidebar sets them
    const sidebar = (
        <aside
            className={clsx(
                'sidebar flex flex-nowrap flex-column no-print',
                isNgc && 'ui-prominent canvas-border canvas-radius'
            )}
            data-expanded={false}
        >
            <div className="logo-container hidden md:flex shrink-0 justify-space-between items-center flex-nowrap gap-0.5">
                <SkeletonLoader width="8rem" height="2rem" />
                <SkeletonLoader width="2.25rem" height="2.25rem" />
            </div>
            {/* SidebarBackButton, a large button */}
            <div className="private-loader-back-button px-3 pb-2 shrink-0 hidden md:flex">
                <SkeletonLoader width="100%" height="2.75rem" />
            </div>
            <SidebarNavSkeleton className="md:mt-2" />
        </aside>
    );

    const header = (
        <Header className={clsx(isProminent && 'ui-prominent')}>
            {/* Hamburger */}
            <SkeletonLoader width="2.25rem" height="2.25rem" className="md:hidden my-auto" />
            {/* Settings search, in the same box as SettingsSearch, which SettingsSearchArea only renders at >=large */}
            <div className="flex-1 flex items-center">
                <div className="searchbox self-center my-auto hidden lg:flex">
                    <SkeletonLoader width="100%" height="2.25rem" />
                </div>
            </div>
            {/* User dropdown */}
            <div className="hidden md:flex items-center flex-nowrap gap-3 ml-auto my-auto">
                <span className="hidden xl:flex flex-column items-end gap-1">
                    <SkeletonLoader width="7rem" height="0.875rem" />
                    <SkeletonLoader width="10rem" height="0.875rem" index={1} />
                </span>
                <SkeletonLoader width="1.75rem" height="1.75rem" index={2} />
            </div>
        </Header>
    );

    return (
        <div className="h-full" aria-busy="true">
            <output className="sr-only">{c('Info').t`Loading ${appName}`}</output>
            <PrivateAppContainer header={header} sidebar={sidebar}>
                <PrivateMainAreaLoading />
            </PrivateAppContainer>
        </div>
    );
};

export default PrivateAppLoaderPage;
