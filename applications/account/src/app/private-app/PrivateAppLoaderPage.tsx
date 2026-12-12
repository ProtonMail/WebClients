import { c } from 'ttag';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import Header from '@proton/components/components/header/Header';
import PrivateAppContainer from '@proton/components/containers/app/PrivateAppContainer';
import PrivateMainAreaLoading from '@proton/components/containers/layout/PrivateMainAreaLoading';
import { getAppName } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';
import { useTheme } from '@proton/theme/ThemeProvider';
import clsx from '@proton/utils/clsx';

const navItemWidths = ['60%', '45%', '70%', '55%', '65%', '50%', '40%', '60%'];

// Mirrors the layout of MainContainer, which can't render before the store is ready
const PrivateAppLoaderPage = () => {
    const appName = getAppName(APPS.PROTONACCOUNT);
    const isProminent = useTheme().information.prominentHeader;

    const sidebar = (
        <aside className="sidebar flex flex-nowrap flex-column no-print" data-expanded={false}>
            <div className="logo-container hidden md:flex shrink-0 justify-space-between items-center flex-nowrap gap-0.5">
                <SkeletonLoader width="8rem" height="2rem" />
                <SkeletonLoader width="2.25rem" height="2.25rem" />
            </div>
            <div className="flex flex-column flex-nowrap px-3 md:mt-2">
                {navItemWidths.map((width, index) => (
                    <div key={index} className="flex items-center h-custom px-3" style={{ '--h-custom': '2.25rem' }}>
                        <SkeletonLoader width={width} height="1rem" index={index} />
                    </div>
                ))}
            </div>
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
