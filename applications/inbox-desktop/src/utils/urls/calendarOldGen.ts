import { FeatureFlag } from "../flags/flags";
import { getFeatureFlagManager } from "../flags/manager";
import { webRequestRouter } from "../electronSession/webRequestRouter";
import { isCalendar } from "./urlTests";
import { CALENDAR_GEN_PARAM, CALENDAR_OLD_GEN, removeQueryParam } from "./urlHelpers";

export const getCalendarOldGenRedirectURL = (details: Electron.OnBeforeRequestListenerDetails) => {
    // Old vs new gen is decided from the document request only, so API, asset and drawer iframe requests are left alone.
    // INDA's own loadURL and reloads are top-level navigations too, so they are covered.
    if (details.resourceType !== "mainFrame" || !isCalendar(details.url)) {
        return undefined;
    }

    if (getFeatureFlagManager().isEnabled(FeatureFlag.CALENDAR_OLD_GEN_DISABLED)) {
        return undefined;
    }

    const url = new URL(details.url);
    if (url.searchParams.get(CALENDAR_GEN_PARAM) === CALENDAR_OLD_GEN) {
        return undefined;
    }

    const otherParams = removeQueryParam(url.search, CALENDAR_GEN_PARAM);
    url.search = [otherParams, `${CALENDAR_GEN_PARAM}=${CALENDAR_OLD_GEN}`].filter(Boolean).join("&");
    return url.href;
};

export const forceCalendarOldGen = () => {
    webRequestRouter.setRedirectResolver(getCalendarOldGenRedirectURL);
};
