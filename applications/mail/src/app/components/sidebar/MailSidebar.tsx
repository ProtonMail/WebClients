import { memo, useCallback, useRef } from 'react';

import { c } from 'ttag';

import { useUser } from '@proton/account/user/hooks';
import { useApi } from '@proton/app-context/useApi';
import { Tooltip } from '@proton/atoms/Tooltip/Tooltip';
import SidebarDrawerItems from '@proton/components/components/drawer/SidebarDrawerItems';
import Sidebar from '@proton/components/components/sidebar/Sidebar';
import SidebarLogo from '@proton/components/components/sidebar/SidebarLogo';
import SidebarNav from '@proton/components/components/sidebar/SidebarNav';
import Spotlight from '@proton/components/components/spotlight/Spotlight';
import AppVersion from '@proton/components/components/version/AppVersion';
import AppsDropdown from '@proton/components/containers/app/AppsDropdown';
import SidebarStorageUpsell from '@proton/components/containers/payments/subscription/SidebarStorageUpsell';
import useActiveBreakpoint from '@proton/components/hooks/useActiveBreakpoint';
import useDisplayContactsWidget from '@proton/components/hooks/useDisplayContactsWidget';
import { useIsNgc } from '@proton/components/hooks/useIsNgc';
import useLocalState from '@proton/components/hooks/useLocalState';
import { IcChevronsLeft } from '@proton/icons/icons/IcChevronsLeft';
import { IcChevronsRight } from '@proton/icons/icons/IcChevronsRight';
import { IcCrossBig } from '@proton/icons/icons/IcCrossBig';
import { IcHamburger } from '@proton/icons/icons/IcHamburger';
import { useOnCompose } from '@proton/mail-composer/containers/ComposeProvider';
import { ComposeTypes } from '@proton/mail-composer/hooks/composer/useCompose';
import { selectHasFocusedComposer } from '@proton/mail-composer/store/composers/composerSelectors';
import { MESSAGE_ACTIONS } from '@proton/mail-message/constants';
import { APPS } from '@proton/shared/lib/constants';
import {
    COLLAPSE_EVENTS,
    SOURCE_EVENT,
    sendRequestCollapsibleSidebarReport,
    useLeftSidebarButton,
} from '@proton/shared/lib/helpers/collapsibleSidebar';
import { isElectronApp } from '@proton/shared/lib/helpers/desktop';
import { CHECKLIST_DISPLAY_TYPE } from '@proton/shared/lib/interfaces/Checklist';
import clsx from '@proton/utils/clsx';

import { useGetStartedChecklist } from '../../containers/onboardingChecklist/provider/GetStartedChecklistProvider';
import { useMailDispatch, useMailSelector } from '../../store/hooks';
import { layoutActions } from '../../store/layout/layoutSlice';
import { selectLayoutIsExpanded } from '../../store/layout/layoutSliceSelectors';
import OnboardingChecklistSidebar from '../onboarding/checklist/sidebar/OnboardingChecklistSidebar';
import MailSidebarList from './MailSidebarList';
import MailSidebarPrimaryButton from './MailSidebarPrimaryButton';
import { MeetBookingSpotlightMail, useBookingPageSpotlight } from './bookingSpotlight/useBookingSpotlight';

const MailSidebar = () => {
    const api = useApi();
    const [user] = useUser();
    const [showSideBar, setShowSideBar] = useLocalState(true, `${user.ID}-${APPS.PROTONMAIL}-left-nav-opened`);
    const { viewportWidth } = useActiveBreakpoint();
    const isNgc = useIsNgc();
    const collapsed = !showSideBar && !viewportWidth['<=small'];

    const bookingSpotlight = useBookingPageSpotlight();

    const onCompose = useOnCompose();
    const dispatch = useMailDispatch();
    const expanded = useMailSelector(selectLayoutIsExpanded);
    const { displayState, canDisplayChecklist } = useGetStartedChecklist();
    const handleCompose = useCallback(() => {
        void onCompose({ type: ComposeTypes.newMessage, action: MESSAGE_ACTIONS.NEW });
    }, [onCompose]);

    const hasComposerInFocus = useMailSelector(selectHasFocusedComposer);

    const logo = <SidebarLogo collapsed={collapsed} to="/inbox" app={APPS.PROTONMAIL} />;

    const displayContactsInHeader = useDisplayContactsWidget();

    const onClickExpandNav = (sourceEvent = SOURCE_EVENT.BUTTON_SIDEBAR) => {
        sendRequestCollapsibleSidebarReport({
            api,
            action: showSideBar ? COLLAPSE_EVENTS.COLLAPSE : COLLAPSE_EVENTS.EXPAND,
            application: APPS.PROTONMAIL,
            sourceEvent,
        });
        setShowSideBar(!showSideBar);
    };

    const navigationRef = useRef<HTMLDivElement>(null);

    const { isScrollPresent } = useLeftSidebarButton({
        navigationRef,
    });

    return (
        <Sidebar
            app={APPS.PROTONMAIL}
            appsDropdown={
                <Spotlight
                    originalPlacement={collapsed ? 'right' : 'bottom'}
                    closeIcon={<IcCrossBig />}
                    className="border-none spotlight--with-illustration"
                    borderRadius="xl"
                    content={<MeetBookingSpotlightMail />}
                    show={bookingSpotlight.shouldShowSpotlight}
                    onClose={bookingSpotlight.onClose}
                    onDisplayed={bookingSpotlight.onDisplayed}
                >
                    <AppsDropdown
                        app={APPS.PROTONMAIL}
                        onDropdownClick={() => {
                            bookingSpotlight.onClose();
                        }}
                    />
                </Spotlight>
            }
            expanded={expanded}
            onToggleExpand={() => {
                dispatch(layoutActions.toggleSidebarExpand());
            }}
            primary={<MailSidebarPrimaryButton collapsed={collapsed} handleCompose={handleCompose} />}
            logo={logo}
            version={<AppVersion />}
            preFooter={<SidebarStorageUpsell app={APPS.PROTONMAIL} />}
            collapsed={collapsed}
            footerVariant={showSideBar ? 'full' : 'hidden'}
            navigationRef={navigationRef}
            hasComposerInFocus={hasComposerInFocus}
        >
            <SidebarNav className="flex *:min-size-auto">
                <MailSidebarList
                    postItems={
                        <>
                            {displayContactsInHeader && (
                                <SidebarDrawerItems
                                    toggleHeaderDropdown={() => {
                                        dispatch(layoutActions.setSidebarExpanded(false));
                                    }}
                                />
                            )}
                            {canDisplayChecklist && displayState === CHECKLIST_DISPLAY_TYPE.REDUCED && !collapsed && (
                                <OnboardingChecklistSidebar />
                            )}
                        </>
                    }
                    collapsed={collapsed}
                    onClickExpandNav={onClickExpandNav}
                />

                {!isElectronApp && (
                    <span
                        className={clsx(
                            'mt-auto',
                            !collapsed && 'absolute bottom-0 right-0 mb-11',
                            isScrollPresent && 'sidebar-collapse-button-container--above-scroll'
                        )}
                    >
                        {collapsed && <div aria-hidden="true" className="border-top my-1 mx-3"></div>}
                        <Tooltip
                            title={
                                showSideBar
                                    ? c('Action').t`Collapse navigation bar`
                                    : c('Action').t`Display navigation bar`
                            }
                            originalPlacement="right"
                        >
                            <button
                                className={clsx(
                                    'hidden md:flex sidebar-collapse-button navigation-link-header-group-control color-weak shrink-0',
                                    !showSideBar && 'sidebar-collapse-button--collapsed',
                                    collapsed ? 'mx-auto' : 'mr-2 ml-auto',
                                    isScrollPresent && 'sidebar-collapse-button--above-scroll'
                                )}
                                onClick={() => onClickExpandNav()}
                                aria-pressed={showSideBar}
                            >
                                {isNgc && <IcHamburger alt={c('Action').t`Show navigation bar`} />}
                                {!isNgc && showSideBar && (
                                    <IcChevronsLeft className="rtl:mirror" alt={c('Action').t`Show navigation bar`} />
                                )}
                                {!isNgc && !showSideBar && (
                                    <IcChevronsRight className="rtl:mirror" alt={c('Action').t`Show navigation bar`} />
                                )}
                            </button>
                        </Tooltip>
                    </span>
                )}
            </SidebarNav>
        </Sidebar>
    );
};

export default memo(MailSidebar);
