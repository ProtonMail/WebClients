import { app, DownloadItem, shell } from "electron";
import { basename } from "node:path";
import { c } from "ttag";
import { appSession } from "../electronSession/partitions";
import { getFeatureFlagManager } from "../flags/manager";
import { FeatureFlag } from "../flags/flags";
import { isMac, isWindows } from "../helpers";
import { notificationLogger } from "../log";
import { DEEPLINK_PROTOCOL, DeepLinkActions, findDeepLink } from "../protocol/deepLinkProtocol";
import { parseURLParams } from "../urls/urlHelpers";
import { stripBidiControls } from "../bidi";
import { buildProtocolToast } from "../notifications/windowsToast";
import { forgetSystemNotification, showSystemNotification } from "../notifications/showSystemNotification";

const DOWNLOAD_ID_KEY = "downloadID";

const MACOS_CLICK_ACTIVATION_DELAY_MS = 200;

const windowsDownloadPaths = new Map<string, string>();

// Windows toast clicks arrive as a deep link, handled by handleShowDownload.
const showWindowsCompletedToast = (title: string, body: string, savePath: string) => {
    const downloadID = crypto.randomUUID();
    windowsDownloadPaths.set(downloadID, savePath);

    const showDownloadLink = `${DEEPLINK_PROTOCOL}:${DeepLinkActions.ShowDownload}?${DOWNLOAD_ID_KEY}=${downloadID}`;
    showSystemNotification({ id: downloadID, options: buildProtocolToast(showDownloadLink, title, body) });
};

const revealInFileManager = (savePath: string) => {
    if (isMac) {
        // macOS activates the app right after a notification click, which would cover a Finder window opened earlier.
        setTimeout(() => shell.showItemInFolder(savePath), MACOS_CLICK_ACTIVATION_DELAY_MS);
        return;
    }

    shell.showItemInFolder(savePath);
};

const showCompletedNotification = (savePath: string) => {
    const title = c("Download notification").t`Download complete`;
    const body = stripBidiControls(basename(savePath));

    if (isWindows) {
        showWindowsCompletedToast(title, body, savePath);
        return;
    }

    showSystemNotification({ options: { title, body }, onClick: () => revealInFileManager(savePath) });
};

const showFailedNotification = (fileName: string) => {
    showSystemNotification({
        options: { title: c("Download notification").t`Download failed`, body: stripBidiControls(fileName) },
    });
};

const handleDownloadDone = (item: DownloadItem, state: "completed" | "cancelled" | "interrupted") => {
    notificationLogger.info("Download done", state);

    if (!getFeatureFlagManager().isEnabled(FeatureFlag.NOTIFICATION_ON_DOWNLOAD_FINISH)) {
        return;
    }

    switch (state) {
        case "completed":
            app.dock?.downloadFinished(item.getSavePath());
            showCompletedNotification(item.getSavePath());
            break;
        case "interrupted":
            showFailedNotification(basename(item.getSavePath()) || item.getFilename());
            break;
        case "cancelled":
            break;
    }
};

export const handleDownloads = () => {
    appSession().on("will-download", (_event, item) => {
        item.once("done", (_doneEvent, state) => handleDownloadDone(item, state));
    });
};

export const handleShowDownload = (argv: string[]): boolean => {
    const url = findDeepLink(argv, DeepLinkActions.ShowDownload);
    if (!url) {
        return false;
    }

    const downloadID = parseURLParams(url)?.get(DOWNLOAD_ID_KEY);
    const savePath = downloadID ? windowsDownloadPaths.get(downloadID) : undefined;
    if (!downloadID || !savePath) {
        notificationLogger.warn("Unknown download ID in show_download deep link");
        return false;
    }

    shell.showItemInFolder(savePath);
    windowsDownloadPaths.delete(downloadID);
    forgetSystemNotification(downloadID);
    return true;
};
