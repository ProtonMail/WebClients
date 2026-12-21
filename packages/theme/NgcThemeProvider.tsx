import type { ReactNode } from 'react';
import { createContext, useCallback, useContext, useLayoutEffect, useState } from 'react';

import type { APP_NAMES } from '@proton/shared/lib/constants';

import DefaultThemeProvider from './ThemeProvider';
import { type NgcApp, getNgcApp } from './ngcApps';
import { getStoredNgcApps, setStoredNgcApp } from './ngcCookieStorage';

interface NgcState {
    isNgc: boolean;
    /** The app the state is about, to remember it for the next load. Undefined outside of Mail, Calendar and Drive. */
    app: NgcApp | undefined;
}

/** Whether the NGC uplift applies. Exported for static renders, such as the boot screens, that only need the value */
export const NgcContext = createContext(false);
const SetNgcContext = createContext<(state: NgcState) => void>(() => {});

/**
 * Whether the NGC uplift applies. Provided by `NgcThemeProvider`, false outside of it (and in the apps that do
 * not use it).
 *
 * Styles are not conditioned with this hook but scoped under `:root[data-ngc]`.
 */
export const useIsNgc = () => useContext(NgcContext);

/**
 * Sets whether the NGC uplift applies, once the flags are known. Does nothing outside of `NgcThemeProvider`.
 */
export const useSetNgc = () => useContext(SetNgcContext);

const getInitialIsNgc = (appName: APP_NAMES) => {
    const app = getNgcApp(appName, window.location.pathname);
    return !!app && getStoredNgcApps().includes(app);
};

interface Props {
    children: ReactNode;
    appName: APP_NAMES;
}

/**
 * The theme provider of the apps that have the NGC uplift (Mail, Calendar, Drive and the Account app, for their
 * settings): the default one, and the `data-ngc` attribute of the root of the document (every uplift style is
 * scoped under `:root[data-ngc]`) with its context.
 *
 * The flags are not known yet when it renders (the app has not bootstrapped), so it starts from the state
 * remembered in a cookie the last time, as the theme does, to get the first paint right. `NgcFlagSync`, under
 * the flags provider, then sets the actual state.
 */
const NgcThemeProvider = ({ children, appName }: Props) => {
    const [isNgc, setIsNgc] = useState(() => getInitialIsNgc(appName));

    useLayoutEffect(() => {
        if (!isNgc) {
            return;
        }
        document.documentElement.setAttribute('data-ngc', '');
        return () => {
            document.documentElement.removeAttribute('data-ngc');
        };
    }, [isNgc]);

    const setNgc = useCallback(({ isNgc, app }: NgcState) => {
        setIsNgc(isNgc);
        if (app) {
            setStoredNgcApp(app, isNgc);
        }
    }, []);

    return (
        <DefaultThemeProvider appName={appName}>
            <NgcContext.Provider value={isNgc}>
                <SetNgcContext.Provider value={setNgc}>{children}</SetNgcContext.Provider>
            </NgcContext.Provider>
        </DefaultThemeProvider>
    );
};

export default NgcThemeProvider;
