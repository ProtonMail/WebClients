import type { SyntheticEvent } from 'react';

import { c } from 'ttag';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import Header from '@proton/components/components/header/Header';
import PrivateAppContainer from '@proton/components/containers/app/PrivateAppContainer';
import PrivateMainArea from '@proton/components/containers/layout/PrivateMainArea';
import { getAppName } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';
import { useTheme } from '@proton/theme/ThemeProvider';
import clsx from '@proton/utils/clsx';

const folderWidths = ['45%', '40%', '35%', '45%', '40%', '30%', '35%', '45%'];
const senderWidths = [
    '8rem',
    '10rem',
    '7rem',
    '9rem',
    '11rem',
    '8rem',
    '10rem',
    '7rem',
    '9rem',
    '8rem',
    '11rem',
    '10rem',
];
const subjectWidths = ['60%', '45%', '55%', '40%', '65%', '50%', '45%', '60%', '55%', '40%', '50%', '65%'];
const drawerButtons = [0, 1, 2, 3, 4];

// Ignore drops while loading: the browser would open the file instead of the app
const preventDefaultEvent = (event: SyntheticEvent) => {
    event.preventDefault();
};

// Mirrors the layout of the mailbox, which can't render before the store is ready
const AppLoaderPage = () => {
    const appName = getAppName(APPS.PROTONMAIL);
    const isProminent = useTheme().information.prominentHeader;

    const sidebar = (
        <aside className="sidebar flex flex-nowrap flex-column no-print" data-expanded={false}>
            <div className="logo-container hidden md:flex shrink-0 justify-space-between items-center flex-nowrap gap-0.5">
                <SkeletonLoader width="8rem" height="2rem" />
                <SkeletonLoader width="2.25rem" height="2.25rem" />
            </div>
            {/* New message */}
            <div className="px-3 pb-2 shrink-0 hidden md:block">
                <SkeletonLoader width="100%" height="2.5rem" />
            </div>
            <div className="flex flex-column flex-nowrap px-3 md:mt-2">
                {folderWidths.map((width, index) => {
                    return (
                        <div
                            key={index}
                            className="flex items-center flex-nowrap gap-3 h-custom px-3"
                            style={{ '--h-custom': '2.25rem' }}
                        >
                            <SkeletonLoader width="1rem" height="1rem" className="shrink-0" index={index} />
                            <SkeletonLoader width={width} height="1rem" index={index} />
                        </div>
                    );
                })}
            </div>
        </aside>
    );

    const header = (
        <Header className={clsx(isProminent && 'ui-prominent')}>
            {/* Hamburger */}
            <SkeletonLoader width="2.25rem" height="2.25rem" className="md:hidden my-auto" />
            {/* The folder name on mobile, and the search field where MailSearchInput shows it */}
            <div className="flex-1 flex items-center">
                <SkeletonLoader width="6rem" height="1.25rem" className="md:hidden ml-2" />
                <div className="searchbox hidden lg:flex pl-3 ml-0.5">
                    <SkeletonLoader width="100%" height="2.25rem" />
                </div>
            </div>
            {/* Settings and user dropdown */}
            <div className="hidden md:flex items-center flex-nowrap gap-3 ml-auto my-auto">
                <SkeletonLoader width="2.25rem" height="2.25rem" />
                <span className="hidden xl:flex flex-column items-end gap-1">
                    <SkeletonLoader width="7rem" height="0.875rem" />
                    <SkeletonLoader width="10rem" height="0.875rem" index={1} />
                </span>
                <SkeletonLoader width="1.75rem" height="1.75rem" index={2} />
            </div>
        </Header>
    );

    // The default row layout
    const messageList = (
        <section className="w-full flex flex-column flex-nowrap overflow-hidden">
            {/* Toolbar */}
            <div
                className="flex items-center flex-nowrap gap-3 px-4 h-custom shrink-0 border-bottom border-weak"
                style={{ '--h-custom': '3rem' }}
            >
                <SkeletonLoader width="1.25rem" height="1.25rem" />
                <SkeletonLoader width="4rem" height="1.25rem" className="hidden md:block" />
                <SkeletonLoader width="4rem" height="1.75rem" className="hidden md:block ml-auto" />
                <SkeletonLoader width="4rem" height="1.75rem" className="hidden md:block" />
            </div>
            {senderWidths.map((senderWidth, index) => {
                return (
                    <div
                        key={index}
                        className="flex flex-nowrap items-center gap-3 px-4 py-3 shrink-0 border-bottom border-weak"
                    >
                        <SkeletonLoader width="2rem" height="2rem" className="shrink-0" index={index} />
                        <div className="flex-1 flex flex-column md:flex-row flex-nowrap md:items-center gap-2 md:gap-6">
                            <SkeletonLoader width={senderWidth} height="1rem" className="max-w-full" index={index} />
                            <SkeletonLoader width={subjectWidths[index]} height="1rem" index={index} />
                        </div>
                        <SkeletonLoader width="3rem" height="1rem" className="shrink-0" index={index} />
                    </div>
                );
            })}
        </section>
    );

    // DrawerSidebar's own styles load with the app
    const drawerSidebar = (
        <div
            className="hidden md:flex flex-column items-center gap-5 py-3 shrink-0 w-custom no-print"
            style={{ '--w-custom': '2.875rem' }}
        >
            {drawerButtons.map((index) => {
                return <SkeletonLoader key={index} width="2.25rem" height="2.25rem" index={index} />;
            })}
        </div>
    );

    return (
        <div
            className="h-full"
            aria-busy="true"
            onDragOver={preventDefaultEvent}
            onDragEnter={preventDefaultEvent}
            onDrop={preventDefaultEvent}
        >
            <output className="sr-only">{c('Info').t`Loading ${appName}`}</output>
            <PrivateAppContainer header={header} sidebar={sidebar}>
                <PrivateMainArea hasToolbar drawerSidebar={drawerSidebar} mainBordered>
                    {messageList}
                </PrivateMainArea>
            </PrivateAppContainer>
        </div>
    );
};

export default AppLoaderPage;
