import { getAppFromPathnameSafe } from '@proton/shared/lib/apps/slugHelper';
import { APPS, type APP_NAMES } from '@proton/shared/lib/constants';

export type NgcApp = typeof APPS.PROTONMAIL | typeof APPS.PROTONCALENDAR | typeof APPS.PROTONDRIVE;

const NGC_APPS: APP_NAMES[] = [APPS.PROTONMAIL, APPS.PROTONCALENDAR, APPS.PROTONDRIVE];

export const getIsNgcApp = (app: APP_NAMES | undefined): app is NgcApp => !!app && NGC_APPS.includes(app);

/**
 * The app concerned by the NGC uplift: the app itself, or for Account the parent app of the settings page
 * (the settings of an app are served by the Account app, under the path of the parent app).
 */
export const getNgcApp = (appName: APP_NAMES, pathname: string): NgcApp | undefined => {
    const app = appName === APPS.PROTONACCOUNT ? getAppFromPathnameSafe(pathname) : appName;
    return getIsNgcApp(app) ? app : undefined;
};
