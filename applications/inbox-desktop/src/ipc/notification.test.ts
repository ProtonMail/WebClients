import type { Mock } from "vitest";
import type { ElectronNotification } from "@proton/desktop/desktopTypes";
import { Notification } from "electron";
import { notificationLogger } from "../utils/log";
import { sentryReport } from "../utils/sentryReport";
import { resetNotificationServerProbeTestOnly, showNotification, windowsToastNotification } from "./notification";

const mockedNotification = Notification as unknown as Mock;
const mockedError = notificationLogger.error as Mock;
const mockedWarn = notificationLogger.warn as Mock;
const mockedReportMessage = sentryReport.reportMessage as Mock;

const { mockShow, mockOn, mockExecFile, platform } = vi.hoisted(() => ({
    mockShow: vi.fn(),
    mockOn: vi.fn(),
    mockExecFile: vi.fn(),
    platform: { isWindows: true, isMac: false, isLinux: false, isSnap: false },
}));

vi.mock("node:child_process", () => ({ execFile: mockExecFile }));

vi.mock("../utils/sentryReport", () => ({ sentryReport: { reportMessage: vi.fn() } }));

vi.mock("electron", () => ({
    Notification: vi.fn(function () {
        return { on: mockOn, show: mockShow };
    }),
    app: { on: vi.fn() },
    nativeImage: { createFromDataURL: vi.fn() },
    WebContentsView: vi.fn(),
}));

vi.mock("../utils/view/viewManagement", () => ({
    bringWindowToFront: vi.fn(),
    openCalendarWithoutReload: vi.fn(),
    getCurrentLocalID: vi.fn(() => "local-1"),
    openMail: vi.fn(),
}));

vi.mock("../utils/view/viewState", () => ({
    getMainWindow: vi.fn(),
}));

vi.mock("../utils/view/windowUtils", () => ({
    isWindowValid: vi.fn(() => true),
}));

vi.mock("../utils/log", () => ({
    ipcLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
    notificationLogger: { info: vi.fn(), error: vi.fn(), warn: vi.fn(), debug: vi.fn() },
}));

vi.mock("../utils/helpers", async (importOriginal) => ({
    ...(await importOriginal<typeof import("../utils/helpers")>()),
    get isWindows() {
        return platform.isWindows;
    },
    get isMac() {
        return platform.isMac;
    },
    get isLinux() {
        return platform.isLinux;
    },
    get isSnap() {
        return platform.isSnap;
    },
}));

vi.mock("../constants/resources", () => ({ getFileResourcePath: vi.fn(() => "/tmp/blank.html") }));

const baseMailPayload: ElectronNotification = {
    title: "New email received",
    body: "From: Alice - Lunch?",
    app: "mail",
    labelID: "0",
    elementID: "element-1",
    messageID: "message-1",
};

describe("windowsToastNotification", () => {
    it("interpolates benign title and body into the text elements", () => {
        const { toastXml } = windowsToastNotification(baseMailPayload, "uuid-1", "local-1");

        expect(toastXml).toContain(`<text id="1">New email received</text>`);
        expect(toastXml).toContain(`<text id="2">From: Alice - Lunch?</text>`);
    });

    it("escapes a markup injection payload in the body instead of emitting raw tags", () => {
        const malicious = `</text><actions><action content="pwn" arguments="evil:uri" activationType="protocol"/></actions><text>`;
        const { toastXml } = windowsToastNotification({ ...baseMailPayload, body: malicious }, "uuid-1", "local-1");

        expect(toastXml).not.toContain("<actions>");
        expect(toastXml).not.toContain("<action ");
        expect(toastXml).toContain("&lt;actions&gt;");
    });

    it("escapes the ampersand separators in the launch attribute", () => {
        const { toastXml } = windowsToastNotification(baseMailPayload, "uuid-1", "local-1");

        const launch = toastXml.match(/launch="([^"]*)"/)?.[1];
        expect(launch).toBeDefined();
        expect(launch).toContain("&amp;");
        expect(launch).not.toMatch(/&(?!amp;)/);
    });
});

type ProbeError = Error & { code?: string | number; killed?: boolean };
type ExecFileCallback = (error: ProbeError | null, stdout: string, stderr: string) => void;

const probeResult = (error: ProbeError | null, stderr = "") =>
    mockExecFile.mockImplementationOnce(
        (_file: string, _args: string[], _options: object, callback: ExecFileCallback) => callback(error, "", stderr),
    );

const UNRESPONSIVE_WARNING = expect.stringMatching(/^Skipping notification .+, notification server unresponsive$/);

describe("showNotification", () => {
    beforeEach(() => {
        vi.clearAllMocks();
        resetNotificationServerProbeTestOnly();
        Object.assign(platform, { isWindows: true, isMac: false, isLinux: false, isSnap: false });
        mockExecFile.mockImplementation(
            (_file: string, _args: string[], _options: object, callback: ExecFileCallback) =>
                callback(new Error("execFile not mocked for this test"), "", ""),
        );
    });

    it("shows a notification for a valid payload", async () => {
        await showNotification(baseMailPayload);

        expect(mockedNotification).toHaveBeenCalledTimes(1);
        expect(mockShow).toHaveBeenCalledTimes(1);
    });

    it("strips bidi control characters before showing the notification", async () => {
        await showNotification({ ...baseMailPayload, body: "From: Bob\u202E - Invoice txt.exe" });

        const { toastXml } = mockedNotification.mock.calls[0][0];
        expect(toastXml).toContain("From: Bob - Invoice txt.exe");
        expect(toastXml).not.toContain("\u202E");
    });

    it("rejects a payload with an unknown app without building a toast", async () => {
        await showNotification({ ...baseMailPayload, app: "drive" as ElectronNotification["app"] });

        expect(mockedNotification).not.toHaveBeenCalled();
        expect(mockShow).not.toHaveBeenCalled();
        expect(mockedError).toHaveBeenCalled();
    });

    it("rejects a payload with unexpected extra keys", async () => {
        await showNotification({ ...baseMailPayload, injected: "<toast/>" } as ElectronNotification);

        expect(mockedNotification).not.toHaveBeenCalled();
        expect(mockShow).not.toHaveBeenCalled();
        expect(mockedError).toHaveBeenCalled();
    });

    it.each([
        ["Windows", { isWindows: true, isMac: false }],
        ["macOS", { isWindows: false, isMac: true }],
    ])("does not probe the notification server on %s", async (_name, platformFlags) => {
        Object.assign(platform, platformFlags);

        await showNotification(baseMailPayload);

        expect(mockExecFile).not.toHaveBeenCalled();
        expect(mockShow).toHaveBeenCalledTimes(1);
    });

    describe("on Linux", () => {
        beforeEach(() => {
            Object.assign(platform, { isWindows: false, isMac: false, isLinux: true });
        });

        it("probes GetCapabilities and shows the notification when the server replies", async () => {
            probeResult(null);

            await showNotification(baseMailPayload);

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
            expect(mockedNotification).toHaveBeenCalledWith({
                title: baseMailPayload.title,
                body: baseMailPayload.body,
            });
            expect(mockShow).toHaveBeenCalledTimes(1);
        });

        it("skips notifications for the rest of the session without re-probing once the server times out", async () => {
            const killedError = Object.assign(new Error("Command failed: gdbus"), { killed: true });
            probeResult(killedError);

            await showNotification(baseMailPayload);
            await showNotification(baseMailPayload);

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

            await showNotification(baseMailPayload);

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

            await showNotification(baseMailPayload);

            expect(mockShow).toHaveBeenCalledTimes(1);
            expect(mockedWarn).not.toHaveBeenCalled();
            expect(mockedReportMessage).not.toHaveBeenCalled();
        });

        it("shares one probe between concurrent notifications and shows them in arrival order", async () => {
            probeResult(null);

            await Promise.all([
                showNotification({ ...baseMailPayload, title: "First" }),
                showNotification({ ...baseMailPayload, title: "Second" }),
            ]);

            expect(mockExecFile).toHaveBeenCalledTimes(1);
            expect(mockedNotification.mock.calls.map(([options]) => options.title)).toEqual(["First", "Second"]);
            expect(mockShow).toHaveBeenCalledTimes(2);
        });

        it("does not probe on snap", async () => {
            platform.isSnap = true;

            await showNotification(baseMailPayload);

            expect(mockExecFile).not.toHaveBeenCalled();
            expect(mockShow).toHaveBeenCalledTimes(1);
        });
    });
});

describe("notification failed handler", () => {
    const mockedInfo = notificationLogger.info as Mock;

    const emitFailed = async (error: string) => {
        await showNotification(baseMailPayload);
        const onFailed = mockOn.mock.calls.find(([eventName]) => eventName === "failed")?.[1];
        expect(onFailed).toBeTypeOf("function");
        onFailed({}, error);
    };

    beforeEach(() => {
        vi.clearAllMocks();
        Object.assign(platform, { isWindows: true, isMac: false, isLinux: false, isSnap: false });
    });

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
        await emitFailed(error);

        expect(mockedReportMessage).not.toHaveBeenCalled();
        expect(mockedInfo).toHaveBeenCalledWith(
            expect.stringMatching(
                new RegExp(
                    `^Notification .+ blocked by Windows notification settings \\(HRESULT: ${hresult}\\), not reporting$`,
                ),
            ),
        );
    });

    it.each([
        [
            "Notification failed - Application capabilities prevent the notification from being delivered. (HRESULT: -2143420142)",
            "-2143420142",
        ],
        [" (HRESULT: -2147024891)", "-2147024891"],
    ])("reports other failures to Sentry with the hresult tag: %s", async (error, hresult) => {
        await emitFailed(error);

        expect(mockedReportMessage).toHaveBeenCalledWith("Notification failed", {
            level: "warning",
            error: new Error(error),
            tags: { notificationUUID: expect.any(String), hresult },
        });
        expect(mockedWarn).toHaveBeenCalledWith(expect.stringContaining(error));
    });

    it("reports an error without HRESULT to Sentry without the hresult tag", async () => {
        await emitFailed("Unknown failure");

        expect(mockedReportMessage).toHaveBeenCalledWith("Notification failed", {
            level: "warning",
            error: new Error("Unknown failure"),
            tags: { notificationUUID: expect.any(String) },
        });
        expect(mockedWarn).toHaveBeenCalledWith(expect.stringContaining("Unknown failure"));
    });
});
