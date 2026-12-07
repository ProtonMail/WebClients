import { useLayoutEffect } from 'react';
import { useLocation } from 'react-router-dom';

import { useConfig } from '@proton/app-context/useConfig';
import { APPS } from '@proton/shared/lib/constants';
import { useSetNgc } from '@proton/theme/NgcThemeProvider';
import { type NgcApp, getNgcApp } from '@proton/theme/ngcApps';
import { useFlag } from '@proton/unleash/useFlag';

interface Flags {
    uplift: boolean;
    mail: boolean;
    calendar: boolean;
    drive: boolean;
}

/**
 * `NgcUplift` is the master toggle, the flag of the app (Mail, Calendar, Drive) then enables it for that app.
 */
export const getIsNgc = (ngcApp: NgcApp | undefined, flags: Flags) => {
    return (
        flags.uplift &&
        ((ngcApp === APPS.PROTONMAIL && flags.mail) ||
            (ngcApp === APPS.PROTONCALENDAR && flags.calendar) ||
            (ngcApp === APPS.PROTONDRIVE && flags.drive))
    );
};

/**
 * Tells the `NgcThemeProvider` whether the NGC uplift applies, from the flags and the app: the current app, or for
 * Account the parent app of the settings page, read from the path.
 *
 * Renders nothing. It must be under the flags provider (and the router), in the apps that use `NgcThemeProvider`:
 * those apps only mount it after their bootstrap, which waits for the flags, so they are known when it first renders.
 */
const NgcFlagSync = () => {
    const { APP_NAME } = useConfig();
    const { pathname } = useLocation();
    const setNgc = useSetNgc();
    const uplift = useFlag('NgcUplift');
    const mail = useFlag('NgcUpliftMail');
    const calendar = useFlag('NGCUpliftCalendar');
    const drive = useFlag('NgcUpliftDrive');

    const app = getNgcApp(APP_NAME, pathname);
    const isNgc = getIsNgc(app, { uplift, mail, calendar, drive });

    useLayoutEffect(() => {
        setNgc({ isNgc, app });
    }, [isNgc, app, setNgc]);

    return null;
};

export default NgcFlagSync;
