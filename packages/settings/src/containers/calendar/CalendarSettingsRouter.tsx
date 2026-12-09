import type { ReactNode } from 'react';
import { useEffect, useMemo } from 'react';
import { Route, Switch, useRouteMatch } from 'react-router-dom';

import { useAddresses } from '@proton/account/addresses/hooks';
import { useCalendarsInfoListener } from '@proton/calendar-settings/eventManager/useCalendarsInfoListener';
import { useLoadAllowedTimeZones } from '@proton/calendar-settings/hooks/useLoadAllowedTimeZones';
import CalendarExportSection from '@proton/calendar-settings/settings/CalendarExportSection';
import CalendarInvitationsSection from '@proton/calendar-settings/settings/CalendarInvitationsSection';
import CalendarLayoutSection from '@proton/calendar-settings/settings/CalendarLayoutSection';
import CalendarOtherPreferencesSection from '@proton/calendar-settings/settings/CalendarOtherPreferencesSection';
import CalendarSubpage from '@proton/calendar-settings/settings/CalendarSubpage';
import CalendarTimeSection from '@proton/calendar-settings/settings/CalendarTimeSection';
import CalendarsSettingsSection from '@proton/calendar-settings/settings/CalendarsSettingsSection';
import { VideoConferenceToggle } from '@proton/calendar-video-conferencing/zoomIntegration/VideoConferenceToggle';
import {
    DEFAULT_CALENDAR_USER_SETTINGS,
    getDefaultCalendar,
    getPersonalCalendars,
    getPreferredActiveWritableCalendar,
    getVisualCalendars,
    groupCalendarsByTaxonomy,
    sortCalendars,
} from '@proton/calendar/calendar';
import { useSubscribedCalendars } from '@proton/calendar/calendarSubscriptions/hooks';
import { useCalendarUserSettings } from '@proton/calendar/calendarUserSettings/hooks';
import { useCalendars } from '@proton/calendar/calendars/hooks';
import { useGetHolidaysDirectory } from '@proton/calendar/holidaysDirectory/hooks';
import { InboxDesktopSettingsSection } from '@proton/components/containers/desktop/InboxDesktopSettingsSection';
import PrivateMainAreaLoading from '@proton/components/containers/layout/PrivateMainAreaLoading';
import PrivateMainSettingsArea from '@proton/components/containers/layout/PrivateMainSettingsArea';
import { getSectionPath } from '@proton/components/containers/layout/helper';
import { SettingsCardMaxWidth, SettingsLayoutVariant } from '@proton/components/containers/layout/interface';
import MobileAppSettingsSection from '@proton/components/containers/mobile/MobileAppSettingsSection';
import useIsInboxElectronApp from '@proton/components/hooks/useIsInboxElectronApp';
import { locales } from '@proton/shared/lib/i18n/locales';
import type { UserModel } from '@proton/shared/lib/interfaces/User';
import noop from '@proton/utils/noop';

import CalendarImportSection from './CalendarImportSection';
import type { getCalendarAppRoutes } from './routes';

interface Props {
    user: UserModel;
    calendarAppRoutes: ReturnType<typeof getCalendarAppRoutes>;
    redirect: ReactNode;
}

const CalendarSettingsRouter = ({ user, calendarAppRoutes, redirect }: Props) => {
    const { path } = useRouteMatch();
    useLoadAllowedTimeZones();

    const [addresses, loadingAddresses] = useAddresses();
    const memoizedAddresses = useMemo(() => addresses || [], [addresses]);

    const [calendars, loadingCalendars] = useCalendars();
    const getHolidaysDirectory = useGetHolidaysDirectory();

    useEffect(() => {
        getHolidaysDirectory().catch(noop);
    }, []);

    const { isElectronEnabled } = useIsInboxElectronApp();

    const {
        allCalendarIDs,
        visualCalendars,
        personalCalendars,
        ownedPersonalCalendars: myCalendars,
        sharedCalendars,
        subscribedCalendars: subscribedCalendarsWithoutParams,
        holidaysCalendars,
        unknownCalendars,
    } = useMemo(() => {
        const visualCalendars = sortCalendars(getVisualCalendars(calendars || []));
        const personalCalendars = getPersonalCalendars(visualCalendars);

        return {
            allCalendarIDs: visualCalendars.map(({ ID }) => ID),
            visualCalendars,
            personalCalendars,
            ...groupCalendarsByTaxonomy(visualCalendars),
        };
    }, [calendars]);
    const { subscribedCalendars, loading: loadingSubscribedCalendars } = useSubscribedCalendars(
        subscribedCalendarsWithoutParams,
        loadingCalendars || loadingAddresses
    );

    const [calendarUserSettings = DEFAULT_CALENDAR_USER_SETTINGS, loadingCalendarUserSettings] =
        useCalendarUserSettings();

    const defaultCalendar = getDefaultCalendar(myCalendars, calendarUserSettings.DefaultCalendarID);
    const preferredPersonalActiveCalendar = getPreferredActiveWritableCalendar(
        visualCalendars,
        calendarUserSettings.DefaultCalendarID
    );

    useCalendarsInfoListener(allCalendarIDs);

    // Only this page has the card layout
    const isDesktopPage = !!useRouteMatch(getSectionPath(path, calendarAppRoutes.routes.desktop));

    if (loadingAddresses || loadingCalendars || loadingCalendarUserSettings) {
        return <PrivateMainAreaLoading variant={isDesktopPage ? SettingsLayoutVariant.Card : undefined} />;
    }

    const {
        routes: { general, calendars: calendarsRoute, interops: interopsRoute, desktop },
    } = calendarAppRoutes;

    return (
        <Switch>
            <Route path={getSectionPath(path, general)}>
                <PrivateMainSettingsArea config={general}>
                    <CalendarTimeSection calendarUserSettings={calendarUserSettings} />
                    <CalendarLayoutSection calendarUserSettings={calendarUserSettings} />
                    <CalendarInvitationsSection calendarUserSettings={calendarUserSettings} locales={locales} />
                    <VideoConferenceToggle />
                    <CalendarOtherPreferencesSection />
                </PrivateMainSettingsArea>
            </Route>
            <Route path={getSectionPath(path, desktop)}>
                <PrivateMainSettingsArea
                    config={desktop}
                    variant={SettingsLayoutVariant.Card}
                    maxWidth={SettingsCardMaxWidth.Medium}
                >
                    <MobileAppSettingsSection />
                    {isElectronEnabled && <InboxDesktopSettingsSection />}
                </PrivateMainSettingsArea>
            </Route>
            <Route path={getSectionPath(path, calendarsRoute)} exact>
                <CalendarsSettingsSection
                    config={calendarsRoute}
                    user={user}
                    addresses={memoizedAddresses}
                    calendars={visualCalendars}
                    myCalendars={myCalendars}
                    subscribedCalendars={subscribedCalendars}
                    loadingSubscribedCalendars={loadingSubscribedCalendars}
                    sharedCalendars={sharedCalendars}
                    holidaysCalendars={holidaysCalendars}
                    unknownCalendars={unknownCalendars}
                    defaultCalendar={defaultCalendar}
                />
            </Route>
            <Route path={`${getSectionPath(path, calendarsRoute)}/:calendarId`}>
                <CalendarSubpage
                    calendars={visualCalendars}
                    addresses={addresses}
                    subscribedCalendars={subscribedCalendars}
                    holidaysCalendars={holidaysCalendars}
                    defaultCalendar={defaultCalendar}
                    user={user}
                />
            </Route>
            <Route path={getSectionPath(path, interopsRoute)} exact>
                <PrivateMainSettingsArea config={interopsRoute}>
                    <CalendarImportSection
                        calendars={visualCalendars}
                        initialCalendar={preferredPersonalActiveCalendar}
                        user={user}
                    />
                    <CalendarExportSection
                        personalCalendars={personalCalendars}
                        fallbackCalendar={defaultCalendar || personalCalendars[0]}
                    />
                </PrivateMainSettingsArea>
            </Route>
            {redirect}
        </Switch>
    );
};

export default CalendarSettingsRouter;
