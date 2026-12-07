import type { Mock } from "vitest";
/* oxlint-disable-next-line inbox-desktop/no-direct-electron-notification */
import { Notification } from "electron";
import { notificationLogger } from "../log";
import { sentryReport } from "../sentryReport";
import { resetNotificationServerProbeTestOnly } from "./notificationServer";
import { showSystemNotification } from "./showSystemNotification";

const mockedNotification = Notification as unknown as Mock;
const mockedWarn = notificationLogger.warn as Mock;
const mockedInfo = notificationLogger.info as Mock;
const mockedReportMessage = sentryReport.reportMessage as Mock;

const { mockShow, mockOn, mockExecFile, platform } = vi.hoisted(() => ({
    mockShow: vi.fn(),
    mockOn: vi.fn(),
    mockExecFile: vi.fn(),
    platform: { isLinux: false, isSnap: false },
}));

vi.mock("node:child_process", () => ({ execFile: mockExecFile }));

vi.mock("../sentryReport", () => ({ sentryReport: { reportMessage: vi.fn() } }));

vi.mock("electron", () => ({
    Notification: vi.fn(function () {
        return { on: mockOn, show: mockShow };
    }),
    app: { on: vi.fn() },
}));

vi.mock("../log", () => ({
    notificationLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock("../helpers", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../helpers")>()),
    get isLinux() {
        return platform.isLinux;
    },
    get isSnap() {
        return platform.isSnap;
    },
}));

const OPTIONS = { title: "Download complete", body: "report.pdf" };

const emitNotificationEvent = (event: "click" | "close" | "failed", ...args: unknown[]) => {
    const [, handler] = mockOn.mock.calls.find(([name]) => name === event)!;
    handler({}, ...args);
};

type ProbeError = Error & { code?: string | number; killed?: boolean };
type ExecFileCallback = (error: ProbeError | null, stdout: string, stderr: string) => void;

const probeResult = (error: ProbeError | null, stderr = "") =>
    mockExecFile.mockImplementationOnce(
        (_file: string, _args: string[], _options: object, callback: ExecFileCallback) => callback(error, "", stderr),
    );

const UNRESPONSIVE_WARNING = expect.stringMatching(/^Skipping notification .+, notification server unresponsive$/);

describe("showSystemNotification", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        resetNotificationServerProbeTestOnly();
        Object.assign(platform, { isLinux: false, isSnap: false });
        mockExecFile.mockImplementation(
            (_file: string, _args: string[], _options: object, callback: ExecFileCallback) =>
                callback(new Error("execFile not mocked for this test"), "", ""),
        );
    });

    it("shows a notification with the given options", async () => {
        await showSystemNotification({ options: OPTIONS });

        expect(mockedNotification).toHaveBeenCalledWith(OPTIONS);
        expect(mockShow).toHaveBeenCalledTimes(1);
    });

    it("calls onClick when the notification is clicked", async () => {
        const onClick = vi.fn();
        await showSystemNotification({ options: OPTIONS, onClick });

        emitNotificationEvent("click");

        expect(onClick).toHaveBeenCalledTimes(1);
    });

    it("reports instead of rejecting when the notification cannot be created", async () => {
        const creationError = new Error("Notification unavailable");
        mockedNotification.mockImplementationOnce(function () {
            throw creationError;
        });

        await expect(showSystemNotification({ id: "notification-1", options: OPTIONS })).resolves.toBeUndefined();

        expect(mockedReportMessage).toHaveBeenCalledWith("Could not show notification", {
            level: "error",
            error: creationError,
            tags: { notificationUUID: "notification-1" },
        });
    });

    it("does not probe the notification server off Linux", async () => {
        await showSystemNotification({ options: OPTIONS });

        expect(mockExecFile).not.toHaveBeenCalled();
        expect(mockShow).toHaveBeenCalledTimes(1);
    });

    describe("on Linux", () => {
        beforeEach(() => {
            platform.isLinux = true;
        });

        it("probes GetCapabilities and shows the notification when the server replies", async () => {
            probeResult(null);

            await showSystemNotification({ options: OPTIONS });

            expect(mockExecFile).toHaveBeenCalledWith(
                "gdbus",
                [
                    "call",
                    "--session",
                    "--timeout",
                    "3",
                    "--dest",
                    "org.freedesktop.Notifications",
                    "--object-path",
                    "/org/freedesktop/Notifications",
                    "--method",
                    "org.freedesktop.Notifications.GetCapabilities",
                ],
                { timeout: 5000, env: expect.objectContaining({ LC_ALL: "C" }) },
                expect.any(Function),
            );
            expect(mockedNotification).toHaveBeenCalledWith(OPTIONS);
            expect(mockShow).toHaveBeenCalledTimes(1);
        });

        it("skips notifications for the rest of the session without re-probing once the server times out", async () => {
            const killedError = Object.assign(new Error("Command failed: gdbus"), { killed: true });
            probeResult(killedError);

            await showSystemNotification({ options: OPTIONS });
            await showSystemNotification({ options: OPTIONS });

            expect(mockExecFile).toHaveBeenCalledTimes(1);
            expect(mockedNotification).not.toHaveBeenCalled();
            expect(mockShow).not.toHaveBeenCalled();
            expect(mockedWarn).toHaveBeenCalledTimes(2);
            expect(mockedWarn).toHaveBeenNthCalledWith(1, UNRESPONSIVE_WARNING);
            expect(mockedWarn).toHaveBeenNthCalledWith(2, UNRESPONSIVE_WARNING);
            expect(mockedReportMessage).toHaveBeenCalledTimes(1);
            expect(mockedReportMessage).toHaveBeenCalledWith("Notification server unresponsive", {
                level: "warning",
                error: killedError,
            });
        });

        it("skips the notification when gdbus reports a D-Bus timeout", async () => {
            probeResult(
                Object.assign(new Error("Command failed: gdbus"), { code: 1, killed: false }),
                "Error: Timeout was reached",
            );

            await showSystemNotification({ options: OPTIONS });

            expect(mockShow).not.toHaveBeenCalled();
            expect(mockedWarn).toHaveBeenCalledWith(UNRESPONSIVE_WARNING);
            expect(mockedReportMessage).toHaveBeenCalledTimes(1);
        });

        it.each([
            ["gdbus is missing", Object.assign(new Error("spawn gdbus ENOENT"), { code: "ENOENT" }), ""],
            ["gdbus is not executable", Object.assign(new Error("spawn gdbus EACCES"), { code: "EACCES" }), ""],
            [
                "no notification server is running",
                Object.assign(new Error("Command failed: gdbus"), { code: 1, killed: false }),
                "Error: GDBus.Error:org.freedesktop.DBus.Error.ServiceUnknown: The name is not activatable",
            ],
        ])("shows the notification without reporting when %s", async (_name, error, stderr) => {
            probeResult(error, stderr);

            await showSystemNotification({ options: OPTIONS });

            expect(mockShow).toHaveBeenCalledTimes(1);
            expect(mockedWarn).not.toHaveBeenCalled();
            expect(mockedReportMessage).not.toHaveBeenCalled();
        });

        it("shares one probe between concurrent notifications and shows them in arrival order", async () => {
            probeResult(null);

            await Promise.all([
                showSystemNotification({ options: { ...OPTIONS, title: "First" } }),
                showSystemNotification({ options: { ...OPTIONS, title: "Second" } }),
            ]);

            expect(mockExecFile).toHaveBeenCalledTimes(1);
            expect(mockedNotification.mock.calls.map(([options]) => options.title)).toEqual(["First", "Second"]);
            expect(mockShow).toHaveBeenCalledTimes(2);
        });

        it("does not probe on snap", async () => {
            platform.isSnap = true;

            await showSystemNotification({ options: OPTIONS });

            expect(mockExecFile).not.toHaveBeenCalled();
            expect(mockShow).toHaveBeenCalledTimes(1);
        });
    });

    describe("when a notification fails", () => {
        const failNotification = async (error: string) => {
            await showSystemNotification({ id: "notification-1", options: OPTIONS });
            emitNotificationEvent("failed", error);
        };

        it.each([
            [
                "Notification failed - Settings prevent the notification from being delivered. (HRESULT: -2143420143)",
                "-2143420143",
            ],
            [
                "Notification failed - Settings prevent the notification type from being delivered. (HRESULT: -2143420140)",
                "-2143420140",
            ],
            [
                "WinAPI: Show failed, ERROR Notification failed - Settings prevent the notification from being delivered. (HRESULT: -2143420143)",
                "-2143420143",
            ],
        ])("logs and skips Sentry when Windows settings block the toast: %s", async (error, hresult) => {
            await failNotification(error);

            expect(mockedReportMessage).not.toHaveBeenCalled();
            expect(mockedInfo).toHaveBeenCalledWith(
                `Notification notification-1 blocked by Windows notification settings (HRESULT: ${hresult}), not reporting`,
            );
        });

        it.each([
            [
                "Notification failed - Application capabilities prevent the notification from being delivered. (HRESULT: -2143420142)",
                "-2143420142",
            ],
            [" (HRESULT: -2147024891)", "-2147024891"],
        ])("reports other failures to Sentry with the hresult tag: %s", async (error, hresult) => {
            await failNotification(error);

            expect(mockedReportMessage).toHaveBeenCalledWith("Notification failed", {
                level: "warning",
                error: new Error(error),
                tags: { notificationUUID: "notification-1", hresult },
            });
            expect(mockedWarn).toHaveBeenCalledWith(`Notification notification-1 failed: ${error}`);
        });

        it("reports an error without HRESULT to Sentry without the hresult tag", async () => {
            await failNotification("Unknown failure");

            expect(mockedReportMessage).toHaveBeenCalledWith("Notification failed", {
                level: "warning",
                error: new Error("Unknown failure"),
                tags: { notificationUUID: "notification-1" },
            });
            expect(mockedWarn).toHaveBeenCalledWith("Notification notification-1 failed: Unknown failure");
        });
    });
});
