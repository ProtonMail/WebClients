import { app, Event, nativeImage, WebContentsView } from "electron";
import {
    bringWindowToFront,
    openCalendarWithoutReload,
    getCurrentLocalID,
    openMail,
} from "../utils/view/viewManagement";
import { getMainWindow } from "../utils/view/viewState";
import { ipcLogger, notificationLogger } from "../utils/log";
import { ElectronNotification, electronNotificationSchema } from "@proton/desktop/desktopTypes";
import { isWindows, isMac } from "../utils/helpers";
import { parseURLParams } from "../utils/urls/urlHelpers";
import { DEEPLINK_PROTOCOL, DeepLinkActions } from "../utils/protocol/deepLinkProtocol";
import { isWindowValid } from "../utils/view/windowUtils";
import { getFileResourcePath } from "../constants/resources";
import { stripBidiControls } from "../utils/bidi";
import { sentryReport } from "../utils/sentryReport";
import { buildProtocolToast } from "../utils/notifications/windowsToast";
import { forgetSystemNotification, showSystemNotification } from "../utils/notifications/showSystemNotification";

const NOTIFICATION_ID_KEY = "notificationID";

export const enum DeepLinkNotificationSource {
    DEEP_LINK = "deep-link",
    OPEN_LINK = "open-link",
}

const findNotificationID = (argv: string[]): string | undefined => {
    const url = argv.find((value: string) => value.includes(`${NOTIFICATION_ID_KEY}=`));
    if (!url) {
        return undefined;
    }

    const params = parseURLParams(url);
    return params?.get(NOTIFICATION_ID_KEY) ?? undefined;
};

export const cleanupDeeplinkNotifications = (argv: string[], source: DeepLinkNotificationSource) => {
    const notificationID = findNotificationID(argv);
    if (!notificationID) {
        return;
    }
    notificationLogger.debug(`Clear notification from ${source}`, notificationID);
    forgetSystemNotification(notificationID);
};

export const handleWinNotification = () => {
    if (!isMac) {
        return;
    }

    app.on("open-url", (_ev: Event, url: string) => {
        cleanupDeeplinkNotifications([url], DeepLinkNotificationSource.OPEN_LINK);
    });
};

async function setBadgeCount(value: number) {
    if (isWindows) {
        const mainWindow = getMainWindow();

        if (!isWindowValid(mainWindow)) {
            return;
        }

        if (value <= 0) {
            mainWindow.setOverlayIcon(null, "");
            return;
        }

        try {
            const size = 32;
            const strValue = value > 99 ? "+" : value.toString();
            const fontSize = value < 10 || value > 99 ? 24 : 20;

            const webContentsView = new WebContentsView();

            await new Promise<void>((resolve) => {
                webContentsView.webContents.once("dom-ready", resolve);
                // We need to load something on the browser view so we can
                // now that DOM is ready to execute injected JS
                const filePath = getFileResourcePath("blank.html");

                webContentsView.webContents.loadURL(`file://${filePath}`);
            });

            const badgeURL = await webContentsView.webContents.executeJavaScript(
                `(${drawBadge})("${strValue}", {badgeSize: ${size}, fontSize: ${fontSize}});`,
                true,
            );

            mainWindow.setOverlayIcon(nativeImage.createFromDataURL(badgeURL), strValue);
        } catch (error) {
            ipcLogger.error("Could not set badge on windows", error);
        }

        return;
    }

    app.setBadgeCount(value);
}

function drawBadge(badgeValue: string, { badgeSize, fontSize }: { badgeSize: number; fontSize: number }) {
    const canvas = document.createElement("canvas");
    canvas.width = badgeSize;
    canvas.height = badgeSize;
    const context = canvas.getContext("2d");

    if (!context) {
        throw new Error("Canvas 2d context is not available");
    }

    context.font = `bold ${fontSize}px sans-serif`;
    context.textAlign = "center";
    context.textBaseline = "middle";
    context.fillStyle = "#c70039";
    context.roundRect(0, 0, badgeSize, badgeSize, badgeSize * 0.1);
    context.fill();
    context.fillStyle = "white";
    context.fillText(badgeValue, badgeSize * 0.5, badgeSize * 0.55);

    return canvas.toDataURL();
}

export const handleIPCBadge = (count: number) => {
    ipcLogger.info("Update badge value", count);

    if (count) {
        if (count < 0) {
            ipcLogger.error("Received invalid badge count", count);
            resetBadge();
        } else {
            setBadgeCount(count);
        }
    } else {
        resetBadge();
    }
};

export const resetBadge = () => {
    ipcLogger.info("Reset badge value");
    setBadgeCount(0);
};

export const windowsToastNotification = (
    payload: ElectronNotification,
    uuid: string,
    localID: string | null,
): { toastXml: string } => {
    const { title, body, app, labelID, elementID, messageID } = payload;

    const action = app === "calendar" ? DeepLinkActions.OpenCalendar : DeepLinkActions.OpenMail;
    const hasValidMailParams = app === "mail" && labelID && labelID !== "" && elementID && elementID !== "";

    let params = `?${NOTIFICATION_ID_KEY}=${uuid}`;

    if (hasValidMailParams) {
        const urlParams = new URLSearchParams();
        urlParams.set("labelID", labelID);
        urlParams.set("elementID", elementID);
        if (messageID) urlParams.set("messageID", messageID);
        urlParams.set(NOTIFICATION_ID_KEY, uuid);
        urlParams.set("localID", localID ?? "null");

        params = `?${urlParams.toString()}`;
    }

    return buildProtocolToast(`${DEEPLINK_PROTOCOL}:${action}${params}`, title, body);
};

const filterSensitive = (payload: ElectronNotification): string =>
    `app="${payload.app}", labelID="${payload.labelID}", elementID="${payload.elementID}"`;

export const showNotification = async (payload: ElectronNotification) => {
    const parsed = electronNotificationSchema.safeParse(payload);
    if (!parsed.success) {
        sentryReport.reportMessage("showNotification parsing failed", {
            level: "error",
            error: parsed.error,
        });
        notificationLogger.error("Ignoring invalid notification payload", parsed.error.flatten());
        return;
    }
    const safePayload = {
        ...parsed.data,
        title: stripBidiControls(parsed.data.title),
        body: stripBidiControls(parsed.data.body),
    };

    const uuid: string = crypto.randomUUID();
    const localID = getCurrentLocalID();
    notificationLogger.debug(`Notification request received ${uuid}, ${localID}:`, filterSensitive(payload));

    const { title, body, app, labelID, elementID, messageID } = safePayload;

    const openNotificationTarget = () => {
        bringWindowToFront();
        switch (app) {
            case "mail": {
                const clickLocalID = getCurrentLocalID();
                notificationLogger.info("Mail notification clicked", uuid, clickLocalID);
                if (localID !== clickLocalID) {
                    notificationLogger.warn(`Wrong localID: ${app}, ${uuid}`);
                    // INDA-440: switch account
                } else {
                    openMail(labelID, elementID, messageID);
                }
                break;
            }
            case "calendar":
                openCalendarWithoutReload();
                break;
            default:
                notificationLogger.error(`Wrong notification app: ${app}, ${uuid}`);
        }
    };

    await showSystemNotification({
        id: uuid,
        options: isWindows ? windowsToastNotification(safePayload, uuid, localID) : { title, body },
        // Windows toast clicks arrive as a deep link in second-instance instead.
        onClick: isWindows ? undefined : openNotificationTarget,
    });
};
