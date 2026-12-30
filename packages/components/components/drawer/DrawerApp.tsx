import type { ReactNode } from 'react';
import { Suspense, useEffect, useLayoutEffect } from 'react';

import { c } from 'ttag';

import { useGetBreachesCounts } from '@proton/account/breaches/breachNotificationsSlice';
import { useConfig } from '@proton/app-context/useConfig';
import { Loader } from '@proton/atoms/Loader/Loader';
import { APPS } from '@proton/shared/lib/constants';
import { getDrawerIframeSrc } from '@proton/shared/lib/drawer/helpers';
import { DRAWER_NATIVE_APPS } from '@proton/shared/lib/drawer/interfaces';
import { useFlag } from '@proton/unleash/useFlag';
import clsx from '@proton/utils/clsx';
import noop from '@proton/utils/noop';

import ErrorBoundary from '../../containers/app/ErrorBoundary';
import StandardErrorPage from '../../containers/app/StandardErrorPage';
import { useReferralDiscover } from '../../containers/referral/hooks/useReferralDiscover';
import useDrawer from '../../hooks/drawer/useDrawer';
import { useIsNgc } from '../../hooks/useIsNgc';
import DrawerBugModal from './DrawerBugModal';
import DrawerSecurityCenterView from './views/DrawerSecurityCenterView';
import DrawerSettingsView from './views/DrawerSettingsView';
import useSecurityCenter from './views/SecurityCenter/useSecurityCenter';
import useLumoInMail from './views/lumoAgent/useLumoInMail';
import DrawerReferralView from './views/referral/DrawerReferralView';
import DrawerVPNView from './views/vpn/DrawerVPNView';
import useVPNDrawer from './views/vpn/useVPNDrawer';

import './DrawerApp.scss';

interface Props {
    /**
     * Shared
     */
    customAppSettings?: ReactNode;
    /** Lumo drawer tab content; supplied by the product so components stays free of @proton/llm. */
    lumoDrawerView?: ReactNode;
    /** Pass aliases section of the security center; supplied by the product so components stays free of @proton/pass. */
    passAliasesView?: ReactNode;
    /** Contacts tab content; supplied by the product so components stays free of @proton/contacts. */
    contactsView?: ReactNode;
    /**
     * Contact modals opened from the drawer iframes (for example the calendar side panel); always mounted.
     * Supplied by the product so components stays free of @proton/contacts.
     */
    contactModals?: ReactNode;
    /**
     * To catch clicks on or bubbling to the `aside` element
     */
    onContainerClick?: () => void;
}

const DrawerApp = ({
    customAppSettings,
    lumoDrawerView,
    passAliasesView,
    contactsView,
    contactModals,
    onContainerClick,
}: Props) => {
    const { APP_NAME } = useConfig();
    const { appInView, iframeSrcMap, setAppInView } = useDrawer();
    const isSecurityCenterEnabled = useSecurityCenter();
    const isVPNDrawerEnabled = useVPNDrawer();
    const isLumoInMailEnabled = useLumoInMail();
    const isLumoInDriveEnabled = useFlag('DriveWebLumo') && APP_NAME === APPS.PROTONDRIVE;
    const isLumoInAppEnabled = isLumoInMailEnabled || isLumoInDriveEnabled;
    const getBreachesCount = useGetBreachesCounts();
    const canDisplayBreachNotifications = useFlag('BreachAlertsNotificationsCommon');
    const isNGCWebDrawer = useFlag('NGCWebDrawer');
    const isNGCNewDomain = useFlag('NGCWebDrawerNewDomain');
    const { canShowDrawerApp } = useReferralDiscover();

    const isDisplayedOnMobile =
        appInView === DRAWER_NATIVE_APPS.CONTACTS || appInView === DRAWER_NATIVE_APPS.SECURITY_CENTER;

    useLayoutEffect(() => {
        if (appInView !== undefined) {
            document.body.classList.add('drawer-is-open');
        }
        document.body.classList.toggle('drawer-is-lumo', appInView === DRAWER_NATIVE_APPS.LUMO);
        return () => {
            document.body.classList.remove('drawer-is-open');
            document.body.classList.remove('drawer-is-lumo');
        };
    }, [appInView]);

    useEffect(() => {
        if (appInView === DRAWER_NATIVE_APPS.LUMO && !isLumoInAppEnabled) {
            setAppInView(undefined);
        }
    }, [appInView, isLumoInAppEnabled]);

    useEffect(() => {
        if (canDisplayBreachNotifications) {
            getBreachesCount().catch(noop);
        }
    }, [getBreachesCount, canDisplayBreachNotifications]);

    const isNgc = useIsNgc();

    return (
        <>
            {contactModals}
            <DrawerBugModal />
            {/* eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-noninteractive-element-interactions */}
            <aside
                className={clsx([
                    'drawer-app bg-norm overflow-hidden no-print',
                    isNgc ? 'canvas-border canvas-radius' : 'border-left border-weak',
                    !appInView && 'hidden',
                    !isDisplayedOnMobile && 'drawer-app--hide-on-mobile',
                ])}
                onClick={onContainerClick}
                aria-labelledby="drawer-heading"
            >
                <ErrorBoundary
                    component={<StandardErrorPage />}
                    initiative={appInView === DRAWER_NATIVE_APPS.SECURITY_CENTER ? 'drawer-security-center' : undefined}
                >
                    <h1 id="drawer-heading" className="sr-only">{
                        // translator: this is a hidden text for a11y purposes => in this case, "Drawer" is the section that contains Contacts/Security center/etc. (can be translated as "Aside panel" if Drawer does not mean anything in your language)
                        c('Header').t`Drawer`
                    }</h1>
                    <div className="drawer-app-inner h-full w-full">
                        {Object.entries(iframeSrcMap)
                            .filter(([, src]) => src)
                            .map(([app, src]) => (
                                <iframe
                                    key={app}
                                    id={`drawer-app-iframe-${app}`}
                                    className={clsx(['drawer-app-view h-full w-full', appInView !== app && 'hidden'])}
                                    src={
                                        src &&
                                        getDrawerIframeSrc({
                                            app,
                                            src,
                                            parentApp: APP_NAME,
                                            isNGCWebDrawer,
                                            isNGCNewDomain,
                                        })
                                    }
                                    title={c('Info').t`Calendar side panel`}
                                    allow="clipboard-read; clipboard-write"
                                />
                            ))}

                        {appInView === DRAWER_NATIVE_APPS.CONTACTS && contactsView}

                        {appInView === DRAWER_NATIVE_APPS.QUICK_SETTINGS && (
                            <DrawerSettingsView customAppSettings={customAppSettings} />
                        )}

                        {isSecurityCenterEnabled && appInView === DRAWER_NATIVE_APPS.SECURITY_CENTER && (
                            <DrawerSecurityCenterView passAliasesView={passAliasesView} />
                        )}

                        {isVPNDrawerEnabled && appInView === DRAWER_NATIVE_APPS.VPN && <DrawerVPNView />}

                        {canShowDrawerApp && appInView === DRAWER_NATIVE_APPS.REFERRAL && <DrawerReferralView />}

                        {isLumoInAppEnabled && appInView === DRAWER_NATIVE_APPS.LUMO && (
                            <Suspense fallback={<Loader size="large" />}>{lumoDrawerView}</Suspense>
                        )}
                    </div>
                </ErrorBoundary>
            </aside>
        </>
    );
};

export default DrawerApp;
