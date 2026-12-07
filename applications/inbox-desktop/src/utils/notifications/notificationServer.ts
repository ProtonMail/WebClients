import { execFile } from "node:child_process";
import { isLinux } from "../helpers";
import { sentryReport } from "../sentryReport";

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
export const isNotificationServerResponsive = async () => {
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
