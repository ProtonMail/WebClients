/* oxlint-disable-next-line inbox-desktop/no-direct-electron-notification */
import { Notification, NotificationConstructorOptions } from "electron";
import { isLinux, isSnap } from "../helpers";
import { notificationLogger } from "../log";
import { sentryReport } from "../sentryReport";
import { isNotificationServerResponsive } from "./notificationServer";

const HRESULT_PATTERN = /\(HRESULT: (-?\d+)\)/;
const WPN_E_NOTIFICATION_DISABLED = "-2143420143";
const WPN_E_NOTIFICATION_TYPE_DISABLED = "-2143420140";
const WINDOWS_NOTIFICATIONS_DISABLED_HRESULTS = new Set([
    WPN_E_NOTIFICATION_DISABLED,
    WPN_E_NOTIFICATION_TYPE_DISABLED,
]);

// Without a reference, a garbage-collected notification no longer emits click events.
const shownNotifications = new Map<string, Notification>();

type SystemNotification = {
    id?: string;
    options: NotificationConstructorOptions;
    onClick?: () => void;
};

export const forgetSystemNotification = (id: string) => {
    shownNotifications.delete(id);
};

const createTrackedNotification = async (
    id: string,
    options: NotificationConstructorOptions,
    onClick: (() => void) | undefined,
) => {
    if (isLinux && !isSnap && !(await isNotificationServerResponsive())) {
        notificationLogger.warn(`Skipping notification ${id}, notification server unresponsive`);
        return;
    }

    const notification = new Notification(options);

    notification.on("click", () => {
        notificationLogger.info("Notification clicked", id);
        forgetSystemNotification(id);
        onClick?.();
    });

    notification.on("failed", (_, error) => {
        forgetSystemNotification(id);
        const hresult = error.match(HRESULT_PATTERN)?.[1];

        // Windows rejects every toast for users who turned off notifications for the app or system-wide.
        // It is a user choice, not actionable, and fires once per notification, so it stays out of Sentry.
        if (hresult && WINDOWS_NOTIFICATIONS_DISABLED_HRESULTS.has(hresult)) {
            notificationLogger.info(
                `Notification ${id} blocked by Windows notification settings (HRESULT: ${hresult}), not reporting`,
            );
            return;
        }

        notificationLogger.warn(`Notification ${id} failed: ${error}`);
        sentryReport.reportMessage("Notification failed", {
            level: "warning",
            error: new Error(error),
            tags: {
                notificationUUID: id,
                ...(hresult && { hresult }),
            },
        });
    });

    notification.on("close", () => {
        notificationLogger.info("Notification closed", id);
        forgetSystemNotification(id);
    });

    shownNotifications.set(id, notification);
    notificationLogger.info("Showing notification", id);
    notification.show();
};

export const showSystemNotification = async ({ id = crypto.randomUUID(), options, onClick }: SystemNotification) => {
    try {
        await createTrackedNotification(id, options, onClick);
    } catch (error) {
        notificationLogger.error("Could not show notification", id, error);
        sentryReport.reportMessage("Could not show notification", {
            level: "error",
            error: error instanceof Error ? error : new Error(String(error)),
            tags: { notificationUUID: id },
        });
    }
};
