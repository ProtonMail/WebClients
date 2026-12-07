import { Notification, app, Event, nativeImage, WebContentsView } from "electron";
import { execFile } from "node:child_process";
import {
    bringWindowToFront,
    openCalendarWithoutReload,
    getCurrentLocalID,
    openMail,
} from "../utils/view/viewManagement";
import { getMainWindow } from "../utils/view/viewState";
import { ipcLogger, notificationLogger } from "../utils/log";
import { ElectronNotification, electronNotificationSchema } from "@proton/desktop/desktopTypes";
import { isWindows, isMac, isLinux, isSnap } from "../utils/helpers";
import { parseURLParams } from "../utils/urls/urlHelpers";
import { DEEPLINK_PROTOCOL, DeepLinkActions } from "../utils/protocol/deepLinkProtocol";
import { isWindowValid } from "../utils/view/windowUtils";
import { getFileResourcePath } from "../constants/resources";
import { escapeXML } from "../utils/xml";
import { stripBidiControls } from "../utils/bidi";
import { sentryReport } from "../utils/sentryReport";

const notifications: Map<string, Notification> = new Map();

const NOTIFICATION_ID_KEY = "notificationID";

const HRESULT_PATTERN = /\(HRESULT: (-?\d+)\)/;
const WPN_E_NOTIFICATION_DISABLED = "-2143420143";
const WPN_E_NOTIFICATION_TYPE_DISABLED = "-2143420140";
const WINDOWS_NOTIFICATIONS_DISABLED_HRESULTS = new Set([
    WPN_E_NOTIFICATION_DISABLED,
    WPN_E_NOTIFICATION_TYPE_DISABLED,
]);

const GDBUS_CALL_TIMEOUT_SECONDS = 3;
const GDBUS_PROCESS_KILL_TIMEOUT_MS = 5000;
const GDBUS_TIMEOUT_STDERR = /Timeout was reached|org\.freedesktop\.DBus\.Error\.NoReply/;
const GET_NOTIFICATION_SERVER_CAPABILITIES_ARGS = [
    "call",
    "--session",
    "--timeout",
    String(GDBUS_CALL_TIMEOUT_SECONDS),
    "--dest",
    "org.freedesktop.Notifications",
    "--object-path",
    "/org/freedesktop/Notifications",
    "--method",
    "org.freedesktop.Notifications.GetCapabilities",
];

let pendingNotificationServerProbe: Promise<boolean> | null = null;
let isNotificationServerUnresponsive = false;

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
    notifications.delete(notificationID);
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

    const launch = `${DEEPLINK_PROTOCOL}:${action}${params}`;

    return {
        toastXml: `<toast launch="${escapeXML(launch)}" activationType="protocol">
                <visual>
                <binding template="ToastText02">
                <text id="1">${escapeXML(title)}</text>
                <text id="2">${escapeXML(body)}</text>
                </binding>
                </visual>
                </toast>`,
    };
};

const filterSensitive = (payload: ElectronNotification): string =>
    `app="${payload.app}", labelID="${payload.labelID}", elementID="${payload.elementID}"`;

/**
 * Pings the notification server over D-Bus via `gdbus`.
 * On timeout, resolves `false` and marks the server unresponsive.
 *
 * @platform linux
 */
const probeNotificationServer = () => {
    if (!isLinux) {
        throw new Error("probeNotificationServer is supported only on Linux");
    }

    return new Promise<boolean>((resolve) => {
        execFile(
            "gdbus",
            GET_NOTIFICATION_SERVER_CAPABILITIES_ARGS,
            { timeout: GDBUS_PROCESS_KILL_TIMEOUT_MS, env: { ...process.env, LC_ALL: "C" } },
            (error, _stdout, stderr) => {
                const timedOut = !!error && (error.killed || GDBUS_TIMEOUT_STDERR.test(stderr));
                if (timedOut) {
                    isNotificationServerUnresponsive = true;
                    sentryReport.reportMessage("Notification server unresponsive", { level: "warning", error });
                }
                resolve(!timedOut);
            },
        );
    });
};

/**
 * Whether the notification server answers over D-Bus.
 * Concurrent callers share one probe; after a timeout, stays `false` for the session.
 *
 * @platform linux
 */
const isNotificationServerResponsive = async () => {
    if (!isLinux) {
        throw new Error("isNotificationServerResponsive is supported only on Linux");
    }

    if (isNotificationServerUnresponsive) {
        return false;
    }

    pendingNotificationServerProbe ??= probeNotificationServer().finally(() => {
        pendingNotificationServerProbe = null;
    });
    return pendingNotificationServerProbe;
};

export const resetNotificationServerProbeTestOnly = () => {
    pendingNotificationServerProbe = null;
    isNotificationServerUnresponsive = false;
};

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

    if (isLinux && !isSnap && !(await isNotificationServerResponsive())) {
        notificationLogger.warn(`Skipping notification ${uuid}, notification server unresponsive`);
        return;
    }

    const { title, body, app, labelID, elementID, messageID } = safePayload;

    const notification = new Notification(
        isWindows ? windowsToastNotification(safePayload, uuid, localID) : { title, body },
    );

    notification.on("click", () => {
        const clickLocalID = getCurrentLocalID();
        notificationLogger.info("Notification clicked", uuid, clickLocalID);

        if (isWindows) {
            notifications.delete(uuid);
            return;
        }

        bringWindowToFront();
        switch (app) {
            case "mail":
                if (localID !== clickLocalID) {
                    notificationLogger.warn(`Wrong localID: ${app}, ${uuid}`);
                    // INDA-440: switch account
                } else {
                    openMail(labelID, elementID, messageID);
                }
                break;
            case "calendar":
                openCalendarWithoutReload();
                break;
            default:
                notificationLogger.error(`Wrong notification app: ${app}, ${uuid}`);
                return;
        }

        notifications.delete(uuid);
    });

    notification.on("failed", (_, error) => {
        notifications.delete(uuid);
        const hresult = error.match(HRESULT_PATTERN)?.[1];

        // Windows rejects every toast for users who turned off notifications for the app or system-wide.
        // It is a user choice, not actionable, and fires once per incoming email, so it stays out of Sentry.
        if (hresult && WINDOWS_NOTIFICATIONS_DISABLED_HRESULTS.has(hresult)) {
            notificationLogger.info(
                `Notification ${uuid} blocked by Windows notification settings (HRESULT: ${hresult}), not reporting`,
            );
            return;
        }

        notificationLogger.warn(`Notification ${uuid} failed: ${error}`);
        sentryReport.reportMessage("Notification failed", {
            level: "warning",
            error: new Error(error),
            tags: {
                notificationUUID: uuid,
                ...(hresult && { hresult }),
            },
        });
    });

    notification.on("close", () => {
        notificationLogger.info("Notification closed", uuid);
        notifications.delete(uuid);
    });

    notifications.set(uuid, notification);
    notificationLogger.info("Showing notification", uuid);
    notification.show();
};
