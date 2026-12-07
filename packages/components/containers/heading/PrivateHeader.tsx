import type { ReactNode } from 'react';

import { useConfig } from '@proton/app-context/useConfig';
import { APPS } from '@proton/shared/lib/constants';
import { isElectronMail } from '@proton/shared/lib/helpers/desktop';
import { useTheme } from '@proton/theme/ThemeProvider';
import clsx from '@proton/utils/clsx';

import type { Props as HeaderProps } from '../../components/header/Header';
import Header from '../../components/header/Header';
import Hamburger from '../../components/sidebar/Hamburger';
import TopNavbar from '../../components/topnavbar/TopNavbar';
import TopNavbarB2BOnboardingButton from '../../components/topnavbar/TopNavbarB2BOnboardingButton';
import TopNavbarList from '../../components/topnavbar/TopNavbarList';
import TopNavbarListItem from '../../components/topnavbar/TopNavbarListItem';
import useSubscriptionStateCookie from '../../hooks/subscriptionStateCookie/useSubscriptionStateCookie';
import { useIsNgc } from '../../hooks/useIsNgc';
import useIsPaidUserCookie from '../../hooks/useIsPaidUserCookie';

interface Props extends HeaderProps {
    onBoardingButton?: ReactNode;
    downloadAppButton?: ReactNode;
    settingsButton?: ReactNode;
    hideSettingsButton?: boolean;
    userDropdown?: ReactNode;
    feedbackButton?: ReactNode;
    floatingButton?: ReactNode;
    /** Required: the header has no default upsell. Pass `TopNavbarUpsell` from `@proton/offers`, or `undefined` for none. */
    upsellButton: ReactNode;
    hideMenuButton?: boolean;
    overrideMenuButton?: ReactNode;
    actionArea?: ReactNode;
    expanded: boolean;
    onToggleExpand?: () => void;
    isSmallViewport?: boolean;
}

const PrivateHeader = ({
    isSmallViewport,
    onBoardingButton,
    upsellButton,
    userDropdown,
    downloadAppButton,
    settingsButton,
    hideSettingsButton = false,
    feedbackButton,
    actionArea,
    floatingButton,
    expanded,
    onToggleExpand,
    hideMenuButton = false,
    overrideMenuButton,
    className,
}: Props) => {
    useSubscriptionStateCookie();
    useIsPaidUserCookie();

    const { APP_NAME } = useConfig();
    const theme = useTheme();
    const isNgc = useIsNgc();
    // The uplift has no prominent header
    const isProminent = theme.information.prominentHeader && !isNgc;

    const isCalendarOnElectron = APP_NAME === APPS.PROTONCALENDAR && isElectronMail;

    return (
        <Header className={clsx(isProminent && 'ui-prominent', isCalendarOnElectron && 'pl-16 md:pl-2', className)}>
            {!hideMenuButton && (overrideMenuButton ?? <Hamburger expanded={expanded} onToggle={onToggleExpand} />)}
            {/* Handle actionArea in components itself rather than here */}
            <div className="flex-1 flex items-center">{actionArea}</div>

            <TopNavbar>
                <TopNavbarList>
                    {!isSmallViewport && <TopNavbarB2BOnboardingButton />}
                    {!isSmallViewport && onBoardingButton}
                    {upsellButton}
                    {feedbackButton ? <TopNavbarListItem noShrink>{feedbackButton}</TopNavbarListItem> : null}
                    {downloadAppButton ? <TopNavbarListItem noShrink>{downloadAppButton}</TopNavbarListItem> : null}
                    {settingsButton && !hideSettingsButton ? (
                        <TopNavbarListItem noShrink className="hidden md:flex">
                            {settingsButton}
                        </TopNavbarListItem>
                    ) : null}
                    {userDropdown && !isSmallViewport ? (
                        <TopNavbarListItem className="relative hidden md:flex">{userDropdown}</TopNavbarListItem>
                    ) : null}
                </TopNavbarList>
            </TopNavbar>
            {isSmallViewport && floatingButton ? floatingButton : null}
        </Header>
    );
};

export default PrivateHeader;
