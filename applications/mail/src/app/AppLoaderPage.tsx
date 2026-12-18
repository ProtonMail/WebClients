import { type SyntheticEvent, useLayoutEffect, useRef } from 'react';

import { c } from 'ttag';

import { SkeletonLoader } from '@proton/atoms/SkeletonLoader/SkeletonLoader';
import Header from '@proton/components/components/header/Header';
import PrivateAppContainer from '@proton/components/containers/app/PrivateAppContainer';
import PrivateMainArea from '@proton/components/containers/layout/PrivateMainArea';
import { getAppName } from '@proton/shared/lib/apps/helper';
import { APPS } from '@proton/shared/lib/constants';
import { useIsNgc } from '@proton/theme/NgcThemeProvider';
import { useTheme } from '@proton/theme/ThemeProvider';
import clsx from '@proton/utils/clsx';

import MailboxSkeletonItem from './components/list/MailboxSkeletonItem';
import { syncSkeletonPulse } from './helpers/skeletonPulse';

import './AppLoaderPage.scss';

const folderWidths = ['45%', '40%', '35%', '45%', '40%', '30%', '35%', '45%'];
// The list's height on a 1440p monitor, below the header and toolbar
const maxListHeight = 1300;
const drawerButtons = [0, 1, 2, 3, 4];
// The default category tabs' label widths in English: Primary, Social, Promotions, Newsletters
const tabLabelWidths = ['3.0625rem', '2.375rem', '4.5rem', '4.6875rem'];

// Ignore drops while loading: the browser would open the file instead of the app
const preventDefaultEvent = (event: SyntheticEvent) => {
    event.preventDefault();
};

// Mirrors the layout of the mailbox, which can't render before the store is ready
const AppLoaderPage = () => {
    const appName = getAppName(APPS.PROTONMAIL);
    const isNgc = useIsNgc();
    // The uplift has no prominent header (PrivateMainArea)
    const isProminent = useTheme().information.prominentHeader && !isNgc;
    const ref = useRef<HTMLDivElement>(null);

    // Continues the pulse of app.ejs's static copy, which this one replaces
    useLayoutEffect(() => {
        syncSkeletonPulse(ref.current);
    }, []);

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

    // As many items as fill tall screens, since the list's own placeholders always reach the bottom
    const skeletonItems = (layout: 'row' | 'column', itemHeight: number) => {
        return [...Array(Math.ceil(maxListHeight / itemHeight)).keys()].map((index) => {
            return <MailboxSkeletonItem key={index} layout={layout} index={index} />;
        });
    };

    const messageList = (
        <section className="w-full flex flex-column flex-nowrap overflow-hidden">
            {/* Toolbar */}
            <div
                className="mail-loader-toolbar flex items-center flex-nowrap gap-3 px-4 h-custom shrink-0 border-bottom border-weak"
                style={{ '--h-custom': '2.8125rem' }}
            >
                <SkeletonLoader width="1.25rem" height="1.25rem" />
                <SkeletonLoader width="4rem" height="1.25rem" className="hidden md:block" />
                <SkeletonLoader width="4rem" height="1.75rem" className="hidden md:block ml-auto" />
                <SkeletonLoader width="4rem" height="1.75rem" className="hidden md:block" />
            </div>
            {/* Category tabs, shown by AppLoaderPage.scss */}
            <div className="mail-loader-tabs flex-nowrap px-2 shrink-0 border-bottom border-weak">
                {tabLabelWidths.map((width, index) => {
                    return (
                        <div key={index} className="mail-loader-tab flex items-center flex-nowrap">
                            <SkeletonLoader width="1rem" height="1rem" className="shrink-0" index={index} />
                            <SkeletonLoader width={width} height="0.9rem" index={index} />
                        </div>
                    );
                })}
            </div>
            {/* The list in the user's layout. AppLoaderPage.scss shows the one the mailbox would use, and the two-line
                items at full width on small screens. Each passes the smallest height its items take, in pixels */}
            <div className="flex-1 flex flex-nowrap overflow-hidden">
                <div className="mail-loader-row-items flex-1 flex-column flex-nowrap">{skeletonItems('row', 48)}</div>
                <div className="mail-loader-column-items is-column flex-column flex-nowrap">
                    {skeletonItems('column', 59)}
                </div>
            </div>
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
            ref={ref}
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
