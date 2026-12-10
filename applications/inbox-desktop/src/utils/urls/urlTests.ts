import { getAppURL } from "../../store/urlStore";
import { mainLogger } from "../log";
import { CALENDAR_GEN_PARAM, removeQueryParam } from "./urlHelpers";

const sessionRegex = /(?!:\/u\/)(\d+)(?!:\/)/g;
export const getLocalID = (url?: string): string | null => {
    if (!url) {
        return null;
    }

    try {
        const pathName = new URL(url).pathname;

        const localID = pathName.match(sessionRegex)?.[0];

        if (!localID || isNaN(Number(localID))) {
            return null;
        }

        return localID;
    } catch (error) {
        mainLogger.error("getLocalID", error);
        return null;
    }
};

export const trimLocalID = (urlString: string) => {
    const url = new URL(urlString);
    url.pathname = url.pathname.replace(/^\/u\/\d+\/?/, "");
    return url.toString();
};

export const isCalendar = (urlString: string) => {
    try {
        const url = new URL(urlString);
        return getAppURL().calendar === url.origin;
    } catch (error) {
        return false;
    }
};

export const isMail = (urlString: string) => {
    try {
        const url = new URL(urlString);
        return getAppURL().mail === url.origin;
    } catch (error) {
        return false;
    }
};

export const isMeet = (urlString: string) => {
    try {
        const url = new URL(urlString);
        return getAppURL().mail.replace("https://mail.", "https://meet.") === url.origin;
    } catch (error) {
        return false;
    }
};

const isCalendarHome = (urlString: string) => {
    try {
        const url = new URL(urlString);

        if (getAppURL().calendar !== url.origin) {
            return false;
        }

        return /^\/u\/(\d+)\/?$/.test(url.pathname); // /u/0;
    } catch (error) {
        return false;
    }
};

const isMailHome = (urlString: string) => {
    try {
        const url = new URL(urlString);

        if (getAppURL().mail !== url.origin) {
            return false;
        }

        return (
            /^\/u\/(\d+)\/?$/.test(url.pathname) || // /u/0
            /^\/u\/(\d+)\/inbox\/?$/.test(url.pathname) // /u/0/inbox
        );
    } catch (error) {
        return false;
    }
};

export const isHome = (urlString: string) => {
    return isMailHome(urlString) || isCalendarHome(urlString);
};

export const isAccount = (urlString: string) => {
    try {
        const url = new URL(urlString);
        return getAppURL().account === url.origin;
    } catch (error) {
        return false;
    }
};

export const isAccountAuthorize = (urlString: string) => {
    try {
        const url = new URL(urlString);

        if (getAppURL().account !== url.origin) {
            return false;
        }

        return /^\/authorize\/?$/i.test(url.pathname);
    } catch (error) {
        return false;
    }
};

export const isAccountSwitch = (urlString: string) => {
    try {
        const url = new URL(urlString);

        if (getAppURL().account !== url.origin) {
            return false;
        }

        return /^\/switch\/?$/i.test(url.pathname);
    } catch (error) {
        return false;
    }
};

export const isAccountLogin = (urlString: string) => {
    try {
        const url = new URL(urlString);

        if (getAppURL().account !== url.origin) {
            return false;
        }

        return /^\/login\/?$/i.test(url.pathname);
    } catch (error) {
        return false;
    }
};

export const isUpgradeURL = (host: string) => {
    try {
        const hostURL = new URL(host);
        return hostURL.pathname.includes("/upgrade") && hostURL.searchParams.size > 0;
    } catch (error) {
        mainLogger.error("isUpgradeURL", error);
        return false;
    }
};

export const isHostAllowed = (host: string) => {
    return Object.values(getAppURL()).some((item) => {
        return new URL(item).host === host;
    });
};

export const isURLAllowed = (urlString: string) => {
    try {
        const url = new URL(urlString);
        return url.protocol === "https:" && !url.username && !url.password && isHostAllowed(url.host);
    } catch (error) {
        return false;
    }
};

export const isHomePage = (url: string) => {
    if (isMailHome(url)) {
        return true;
    }

    if (isCalendarHome(url)) {
        return true;
    }
};

/**
 * The Mail composer opens Calendar with `?action=create-booking` to open the booking page creation sidebar.
 * `isSameURL` ignores the query on home pages, so this URL has to be loaded explicitly or Calendar never sees it.
 */
export const isCalendarCreateBookingURL = (urlString: string) => {
    try {
        const url = new URL(urlString);
        return getAppURL().calendar === url.origin && url.searchParams.get("action") === "create-booking";
    } catch (error) {
        return false;
    }
};

const removeCalendarGenParam = (urlString: string) => {
    if (!isCalendar(urlString)) {
        return urlString;
    }

    const url = new URL(urlString);
    if (!url.searchParams.has(CALENDAR_GEN_PARAM)) {
        return urlString;
    }

    url.search = removeQueryParam(url.search, CALENDAR_GEN_PARAM);
    return url.href;
};

export const isSameURL = (urlStringA: string, urlStringB: string) => {
    const urlA = removeCalendarGenParam(urlStringA);
    const urlB = removeCalendarGenParam(urlStringB);

    if (urlA === urlB) {
        return true;
    }

    if (urlA.replace(/\/$/, "") === urlB.replace(/\/$/, "")) {
        return true;
    }

    return isHomePage(urlA) && isHomePage(urlB);
};
